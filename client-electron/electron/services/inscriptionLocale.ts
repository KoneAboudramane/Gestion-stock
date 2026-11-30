import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";

import { colonnesDeLaTable, executer, unResultat } from "../db/helpers";
import { sauvegarder } from "../db/index";
import { REGISTRE_CLIENT } from "../db/registre";
import { appelerApi, connexion, estErreurReseau, ouvrirSessionLocale } from "./auth";
import type { Session } from "./auth";

/**
 * "Créer une boutique" hors-ligne, depuis l'Espace Admin (voir Inscription.tsx) :
 * contrairement à l'ancien flux (DemandeInscription, en attente de validation
 * par email), la boutique est créée directement en local — utilisable tout de
 * suite, exactement comme n'importe quelle boutique déjà installée (voir
 * CLAUDE.md : SQLite local = source de vérité). "Activer en ligne" plus tard
 * (voir activerEnLigne ci-dessous) est un geste séparé, jamais un préalable.
 *
 * Reprend ROLES_PAR_DEFAUT["Patron"] (comptes/services.py) : pas d'appel
 * serveur possible ici pour l'obtenir, donc dupliqué — à garder synchronisé
 * si la matrice de permissions change côté backend.
 */
const PERMISSIONS_PATRON: Record<string, boolean> = {
  vendre: true,
  consulter_stock: true,
  gerer_clients: true,
  gerer_produits_stock_achats: true,
  voir_benefices_achat: true,
  modifier_prix: true,
  annuler_vente: true,
  voir_rapports_complets: true,
  gerer_utilisateurs_reglages: true,
  consulter_tresorerie: true,
  enregistrer_depense: true,
  gerer_tresorerie: true,
  consulter_comptabilite: true,
  saisir_vente_differee: true,
};

/** Essai gratuit de 15 jours à l'ouverture (même durée que comptes/services.py::DUREE_ESSAI). */
const DUREE_ESSAI_JOURS = 15;

function finEssai(): string {
  return new Date(Date.now() + DUREE_ESSAI_JOURS * 86_400_000).toISOString();
}

export class ErreurInscriptionLocale extends Error {}

/** Options choisies dans l'assistant « Créer une boutique » (sinon : essai gratuit, 100 % local, réseau non activé). */
export interface OptionsCreationBoutique {
  formule: string;
  /** Fin de la période choisie (payée, offerte ou essai) ; null = essai gratuit de 15 jours. */
  dateFin: string | null;
  nature?: "paiement" | "offert" | "essai";
  montant?: number;
  mode?: string;
  reference?: string;
  synchroAutorisee: boolean;
  reseauAutorise: boolean;
  /** Carte « 📱 Appli mobile » dans les Réglages de la boutique. */
  appliMobileAutorisee?: boolean;
}

/** Assistant « Créer une boutique » (Inscription.tsx). */
export interface ParametresCreationBoutique {
  boutiqueNom: string;
  telephone?: string;
  adresse?: string;
  devise?: string;
  username: string;
  password: string;
  email: string;
  patronTelephone?: string;
  prenom?: string;
  nom?: string;
  /** Le patron choisira son propre mot de passe à sa première connexion. */
  doitChanger?: boolean;
  options?: OptionsCreationBoutique;
}

/** Corps commun de /auth/enregistrer-boutique-locale/ (création en ligne et « Activer en ligne »). */
function corpsEnregistrement(boutiqueId: string, p: ParametresCreationBoutique): Record<string, unknown> {
  const o = p.options;
  return {
    boutique_id: boutiqueId,
    boutique_nom: p.boutiqueNom,
    boutique_adresse: p.adresse ?? "",
    boutique_telephone: p.telephone ?? "",
    boutique_email: p.email,
    boutique_devise: p.devise || "FCFA",
    patron_username: p.username,
    patron_password: p.password,
    patron_email: p.email,
    patron_telephone: p.patronTelephone ?? "",
    patron_first_name: p.prenom ?? "",
    patron_last_name: p.nom ?? "",
    patron_doit_changer: !!p.doitChanger,
    ...(o
      ? {
          formule: o.formule,
          synchro_autorisee: o.synchroAutorisee,
          reseau_autorise: o.reseauAutorise,
          appli_mobile_autorisee: !!o.appliMobileAutorisee,
          ...(o.dateFin
            ? {
                date_fin: o.dateFin,
                nature: o.nature ?? "offert",
                ...(o.nature === "paiement" ? { montant: o.montant ?? 0, mode: o.mode ?? "", reference: o.reference ?? "" } : {}),
              }
            : {}),
        }
      : {}),
  };
}

/** Ligne de la boutique sur ce poste, avec ses options. */
function insererBoutiqueLocale(boutiqueId: string, p: ParametresCreationBoutique, synchronise: 0 | 1): void {
  const maintenant = new Date().toISOString();
  const o = p.options;
  executer(
    `INSERT INTO boutiques
       (id, nom, adresse, telephone, email, devise, actif, date_expiration_abonnement, formule,
        synchro_autorisee, reseau_autorise, appli_mobile_autorisee, date_creation, date_modification, synchronise, supprime)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      boutiqueId,
      p.boutiqueNom,
      p.adresse ?? "",
      p.telephone ?? "",
      p.email,
      p.devise || "FCFA",
      o?.dateFin ?? finEssai(),
      o?.formule ?? "essentiel",
      o?.synchroAutorisee ? 1 : 0,
      o?.reseauAutorise ? 1 : 0,
      o?.appliMobileAutorisee ? 1 : 0,
      maintenant,
      maintenant,
      synchronise,
    ],
  );
  sauvegarder();
}

export interface BoutiqueLocaleEnAttente {
  boutiqueId: string;
  utilisateurIdLocal: string;
  boutiqueNom: string;
  adresse: string;
  telephone: string;
  email: string;
  devise: string;
  patronUsername: string;
  patronEmail: string;
  patronTelephone: string;
  /** Ajoutés par l'assistant (absents des créations plus anciennes). */
  patronPrenom?: string;
  patronNom?: string;
  patronDoitChanger?: boolean;
  options?: OptionsCreationBoutique;
}

function cheminEnAttente(): string {
  return path.join(app.getPath("userData"), "boutique-locale-en-attente.json");
}

export function lireBoutiqueLocaleEnAttente(): BoutiqueLocaleEnAttente | null {
  const chemin = cheminEnAttente();
  if (!fs.existsSync(chemin)) return null;
  try {
    return JSON.parse(fs.readFileSync(chemin, "utf-8"));
  } catch {
    return null;
  }
}

function enregistrerEnAttente(entree: BoutiqueLocaleEnAttente): void {
  fs.writeFileSync(cheminEnAttente(), JSON.stringify(entree, null, 2));
}

function effacerEnAttente(): void {
  const chemin = cheminEnAttente();
  if (fs.existsSync(chemin)) fs.unlinkSync(chemin);
}

/**
 * Un poste = une boutique (voir CLAUDE.md, même hypothèse que abonnementAdmin.ts) :
 * bloque la création si ce poste sert déjà à une boutique existante, pour ne
 * jamais mélanger deux boutiques dans le même SQLite local.
 */
export function creerBoutiqueLocale(params: ParametresCreationBoutique): Session {
  const dejaInstallee = unResultat<{ id: string }>("SELECT id FROM boutiques LIMIT 1");
  if (dejaInstallee) {
    throw new ErreurInscriptionLocale("Ce poste est déjà utilisé pour une boutique existante.");
  }

  const boutiqueId = randomUUID();
  const utilisateurIdLocal = randomUUID();
  insererBoutiqueLocale(boutiqueId, params, 0);

  // Tout ce qu'il faudra envoyer au serveur à « Activer en ligne » (sauf le mot de passe, redemandé).
  enregistrerEnAttente({
    boutiqueId,
    utilisateurIdLocal,
    boutiqueNom: params.boutiqueNom,
    adresse: params.adresse ?? "",
    telephone: params.telephone ?? "",
    email: params.email,
    devise: params.devise || "FCFA",
    patronUsername: params.username,
    patronEmail: params.email,
    patronTelephone: params.patronTelephone ?? "",
    patronPrenom: params.prenom ?? "",
    patronNom: params.nom ?? "",
    patronDoitChanger: !!params.doitChanger,
    options: params.options,
  });

  const session: Session = {
    accessToken: "",
    refreshToken: "",
    utilisateurId: utilisateurIdLocal,
    username: params.username,
    boutiqueId,
    boutiqueNom: params.boutiqueNom,
    role: "Patron",
    permissions: PERMISSIONS_PATRON,
    depotId: null,
    depotNom: null,
    synchroAutorisee: !!params.options?.synchroAutorisee,
    doitChangerMotDePasse: params.doitChanger || undefined,
  };
  ouvrirSessionLocale(params.username, params.password, session);

  return session;
}

export type ResultatCreationEnLigne = { statut: "enLigne"; session: Session } | { statut: "horsLigne"; session: Session };

/**
 * "Créer une boutique" en ligne, depuis l'Espace Admin (voir Inscription.tsx) :
 * enregistre directement le compte côté serveur (comme "Créer une boutique"
 * dans Django admin, voir comptes/admin.py::vue_creation_boutique) — le
 * Patron peut se connecter tout de suite, y compris depuis un autre appareil,
 * plutôt que l'ancien flux "demande en attente de validation par email".
 * Les identifiants admin déjà saisis pour franchir le verrou Espace Admin
 * suffisent : pas de ré-authentification, pas d'approbation séparée.
 *
 * Si le réseau n'est finalement pas disponible malgré ce choix, repli
 * automatique sur la création hors-ligne habituelle (voir creerBoutiqueLocale)
 * plutôt que de bloquer l'admin.
 */
export async function creerBoutiqueEnLigne(
  usernameAdmin: string,
  passwordAdmin: string,
  params: ParametresCreationBoutique,
): Promise<ResultatCreationEnLigne> {
  const dejaInstallee = unResultat<{ id: string }>("SELECT id FROM boutiques LIMIT 1");
  if (dejaInstallee) {
    throw new ErreurInscriptionLocale("Ce poste est déjà utilisé pour une boutique existante.");
  }

  const boutiqueId = randomUUID();
  try {
    await appelerApi("/auth/enregistrer-boutique-locale/", {
      username: usernameAdmin,
      password: passwordAdmin,
      ...corpsEnregistrement(boutiqueId, params),
    });
    insererBoutiqueLocale(boutiqueId, params, 1);

    // Vrais jetons JWT via une connexion réelle, plutôt qu'une session bricolée
    // avec des jetons vides : sans ça, toute requête authentifiée ultérieure
    // (rafraichirPermissions, synchro...) échoue en 401 sans erreur visible, et
    // "Vérifier l'activation" reste bloqué pour toujours même une fois
    // l'abonnement activé côté serveur.
    const session = await connexion(params.username, params.password);
    return { statut: "enLigne", session };
  } catch (erreur) {
    if (!estErreurReseau(erreur)) throw erreur;
    return { statut: "horsLigne", session: creerBoutiqueLocale(params) };
  }
}

/**
 * Remplace l'id local provisoire du Patron par le vrai id (AutoField) que le
 * serveur vient d'attribuer, partout où il a pu être utilisé comme référence
 * "utilisateur" (ventes, mouvements de stock, dépenses...) pendant la période
 * hors-ligne — sans ça, ces lignes déjà créées pointeraient vers un id que le
 * serveur ne connaît pas et échoueraient au premier push après activation.
 */
function reconcilierUtilisateurLocal(utilisateurIdLocal: string, utilisateurIdReel: string): void {
  for (const entree of REGISTRE_CLIENT) {
    const colonnes = colonnesDeLaTable(entree.tableLocale);
    for (const colonneFK of ["utilisateur_id", "utilisateur_source_id"]) {
      if (!colonnes.includes(colonneFK)) continue;
      executer(`UPDATE ${entree.tableLocale} SET ${colonneFK} = ? WHERE ${colonneFK} = ?`, [
        utilisateurIdReel,
        utilisateurIdLocal,
      ]);
    }
  }
  sauvegarder();
}

/**
 * "Activer en ligne" (voir Réglages > Synchronisation) : enregistre pour de
 * vrai, côté serveur, une boutique jusqu'ici uniquement locale — geste séparé
 * de la création, jamais un préalable. Le mot de passe du Patron est
 * redemandé ici (jamais conservé en clair depuis la création) : le serveur en
 * a besoin pour créer le vrai compte Django.
 */
export async function activerEnLigne(
  usernameAdmin: string,
  passwordAdmin: string,
  patronPassword: string,
  session: Session,
): Promise<Session> {
  const enAttente = lireBoutiqueLocaleEnAttente();
  if (!enAttente) throw new ErreurInscriptionLocale("Aucune boutique hors-ligne en attente sur ce poste.");

  const donnees = await appelerApi("/auth/enregistrer-boutique-locale/", {
    username: usernameAdmin,
    password: passwordAdmin,
    ...corpsEnregistrement(enAttente.boutiqueId, {
      boutiqueNom: enAttente.boutiqueNom,
      adresse: enAttente.adresse,
      telephone: enAttente.telephone,
      devise: enAttente.devise,
      username: enAttente.patronUsername,
      password: patronPassword,
      email: enAttente.patronEmail,
      patronTelephone: enAttente.patronTelephone,
      prenom: enAttente.patronPrenom,
      nom: enAttente.patronNom,
      doitChanger: enAttente.patronDoitChanger,
      options: enAttente.options,
    }),
  });

  const utilisateurIdReel = String(donnees.utilisateur_id);
  reconcilierUtilisateurLocal(enAttente.utilisateurIdLocal, utilisateurIdReel);
  effacerEnAttente();

  const sessionMiseAJour: Session = { ...session, utilisateurId: utilisateurIdReel };
  ouvrirSessionLocale(enAttente.patronUsername, patronPassword, sessionMiseAJour);
  return sessionMiseAJour;
}

/** Assistant : l'identifiant du patron est-il libre ? null sans internet (vérifié à l'enregistrement en ligne). */
export async function identifiantDisponible(usernameAdmin: string, passwordAdmin: string, identifiant: string): Promise<boolean | null> {
  try {
    const donnees = await appelerApi("/auth/identifiant-disponible/", { username: usernameAdmin, password: passwordAdmin, identifiant });
    return Boolean(donnees?.disponible);
  } catch {
    return null;
  }
}
