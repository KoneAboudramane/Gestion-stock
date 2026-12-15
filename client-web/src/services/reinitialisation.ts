import { desactiverComptesNonPatron } from "../api/authHorsLigne";
import { ouvrirBaseDeDonnees } from "../db";
import { REGISTRE_CLIENT } from "../db/registre";
import type { ReinitialisationLocale } from "../db/schema";
import { estAppliMobile } from "../lib/appliAndroid";
import {
  chiffrer,
  deriverCle,
  etatSauvegarde,
  exporterDonnees,
  nomFichierSauvegarde,
  sauvegarderMaintenant,
} from "./sauvegarde";

/**
 * Réinitialisation de la boutique sur cet appareil (docs/plan_reinitialisation_boutique.md),
 * port de client-electron/electron/services/reinitialisation.ts.
 *
 * La base IndexedDB d'un appareil ne sert qu'à une boutique (db/registre.ts) :
 * effacer = vider les magasins concernés.
 */

export type NiveauReinitialisation = "activite" | "tout";

export interface EtatReinitialisation {
  generation: number;
  attente: ReinitialisationLocale["attente"];
}

/** Référentiel : gardé par « activite », effacé par « tout ». */
const TABLES_REFERENTIEL = new Set([
  "catalogue.Categorie",
  "catalogue.Unite",
  "catalogue.Produit",
  "catalogue.Attribut",
  "catalogue.ValeurAttribut",
  "catalogue.Variante",
  "catalogue.VarianteValeur",
  "catalogue.LigneRecette",
  "stock.Depot",
  "clients.Client",
  "fournisseurs.Fournisseur",
  "configuration.Parametre",
]);

/** Réglages de l'abonnement, jamais effacés. */
const PARAMETRES_CONSERVES = new Set(["code_activation"]);

export async function etatReinitialisation(boutiqueId: string): Promise<EtatReinitialisation> {
  const db = await ouvrirBaseDeDonnees();
  const ligne = await db.get("reinitialisation_boutique", boutiqueId);
  return { generation: Number(ligne?.generation ?? 0), attente: ligne?.attente ?? null };
}

async function ecrireEtat(boutiqueId: string, etat: EtatReinitialisation): Promise<void> {
  const db = await ouvrirBaseDeDonnees();
  await db.put("reinitialisation_boutique", { boutique_id: boutiqueId, generation: etat.generation, attente: etat.attente });
}

export async function generationLocale(boutiqueId: string): Promise<number> {
  return (await etatReinitialisation(boutiqueId)).generation;
}

/** Le dépôt gardé par « Tout effacer » : le plus ancien encore actif. */
async function depotAGarder(): Promise<string | null> {
  const db = await ouvrirBaseDeDonnees();
  const depots = (await db.getAll("depots")) as unknown as Record<string, unknown>[];
  const tries = [...depots].sort((a, b) => String(a.date_creation ?? "").localeCompare(String(b.date_creation ?? "")));
  const actif = tries.find((d) => !Number(d.supprime)) ?? tries[0];
  return actif ? String(actif.id) : null;
}

/**
 * Efface les données de cet appareil. `tout` : niveau « Tout effacer » (`depotGarde` reste).
 * `complet` : tout ce qui se synchronise — appareil qui suit une réinitialisation et va tout recharger.
 */
export async function effacerDonneesLocales(
  mode: NiveauReinitialisation | "complet",
  depotGarde: string | null = null,
): Promise<void> {
  const toutEffacer = mode !== "activite";
  const db = await ouvrirBaseDeDonnees();
  const magasins = REGISTRE_CLIENT.filter(
    (e) => e.table !== "comptes.Boutique" && (toutEffacer || !TABLES_REFERENTIEL.has(e.table)),
  );
  const noms = [...magasins.map((e) => e.store), "stocks"];
  const transaction = db.transaction(noms as never, "readwrite");
  await (transaction.objectStore("stocks" as never) as unknown as IDBObjectStore).clear();
  for (const entree of magasins) {
    const magasin = transaction.objectStore(entree.store as never) as unknown as {
      clear(): Promise<void>;
      getAll(): Promise<Record<string, unknown>[]>;
      delete(cle: string): Promise<void>;
    };
    const garderDepot = entree.table === "stock.Depot" && mode === "tout" && depotGarde;
    const garderParametres = entree.table === "configuration.Parametre" && mode !== "complet";
    if (!garderDepot && !garderParametres) {
      await magasin.clear();
      continue;
    }
    for (const ligne of await magasin.getAll()) {
      if (garderDepot && ligne.id === depotGarde) continue;
      if (garderParametres && PARAMETRES_CONSERVES.has(String(ligne.cle))) continue;
      await magasin.delete(String(ligne.id));
    }
  }
  await transaction.done;
}

function telecharger(octets: Uint8Array, nom: string): void {
  const url = URL.createObjectURL(new Blob([octets as BlobPart], { type: "application/octet-stream" }));
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nom;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Copie de toutes les données avant d'effacer : la sauvegarde paramétrée (téléphone) si elle
 * existe ; sinon, dans un navigateur, un fichier .gsbak chiffré avec le mot de passe du Patron
 * est téléchargé (restaurable sur un téléphone). Renvoie où elle est, ou null si aucune copie
 * n'a pu être faite (téléphone sans sauvegarde paramétrée et sans mot de passe).
 */
export async function copieAvantReinitialisation(
  boutiqueId: string,
  boutiqueNom: string,
  motDePasse: string | null,
  maintenant = new Date(),
): Promise<string | null> {
  try {
    if ((await etatSauvegarde(maintenant)).configuree) {
      const etat = await sauvegarderMaintenant(maintenant);
      return etat.dernierFichier ?? "sauvegarde";
    }
  } catch {
    // Dossier inaccessible : on tente la copie téléchargée ci-dessous.
  }
  if (!motDePasse || estAppliMobile) return null;
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const contenu = await chiffrer(await exporterDonnees(boutiqueId, boutiqueNom), await deriverCle(motDePasse, sel), sel);
  const nom = nomFichierSauvegarde(boutiqueNom, maintenant).replace(/\.gsbak$/, "_avant-reinitialisation.gsbak");
  telecharger(contenu, nom);
  return nom;
}

export class ReinitialisationInterditeError extends Error {}

/**
 * Réinitialisation demandée par le Patron sur cet appareil (mot de passe déjà vérifié).
 * Fonctionne hors ligne : la réinitialisation reste à transmettre au serveur.
 */
export async function reinitialiserLocalement(params: {
  boutiqueId: string;
  boutiqueNom: string;
  role: string;
  niveau: NiveauReinitialisation;
  estCaisse: boolean;
  motDePasse: string;
  maintenant?: Date;
}): Promise<EtatReinitialisation & { copie: string | null }> {
  if (params.role !== "Patron") throw new ReinitialisationInterditeError("Seul le Patron peut réinitialiser la boutique.");
  if (params.estCaisse) {
    throw new ReinitialisationInterditeError(
      "Cet appareil est branché au poste principal : réinitialisez la boutique depuis le poste principal.",
    );
  }
  if (params.niveau !== "activite" && params.niveau !== "tout") {
    throw new ReinitialisationInterditeError("Niveau de réinitialisation inconnu.");
  }
  const maintenant = params.maintenant ?? new Date();
  const copie = await copieAvantReinitialisation(params.boutiqueId, params.boutiqueNom, params.motDePasse, maintenant);
  const actuel = await etatReinitialisation(params.boutiqueId);
  const depotGarde = params.niveau === "tout" ? await depotAGarder() : null;

  await effacerDonneesLocales(params.niveau, depotGarde);
  if (params.niveau === "tout") desactiverComptesNonPatron(params.boutiqueId);

  // Deux réinitialisations hors ligne de suite : le serveur n'en reçoit qu'une, au niveau le plus fort.
  const niveau: NiveauReinitialisation = actuel.attente?.niveau === "tout" ? "tout" : params.niveau;
  const generation = actuel.generation + 1;
  const etat: EtatReinitialisation = {
    generation,
    attente: {
      generation,
      niveau,
      date: maintenant.toISOString(),
      depotConserve: depotGarde ?? actuel.attente?.depotConserve ?? null,
    },
  };
  await ecrireEtat(params.boutiqueId, etat);
  return { ...etat, copie };
}

/** Le serveur a accepté la réinitialisation transmise : plus rien en attente. */
export async function marquerReinitialisationTransmise(boutiqueId: string): Promise<void> {
  const etat = await etatReinitialisation(boutiqueId);
  await ecrireEtat(boutiqueId, { generation: etat.generation, attente: null });
}

/**
 * La boutique a été réinitialisée ailleurs : copie (si la sauvegarde est paramétrée),
 * effacement de tout ce qui se synchronise, nouvelle génération. L'appelant recharge tout.
 */
export async function suivreReinitialisation(
  boutiqueId: string,
  boutiqueNom: string,
  generationServeur: number,
): Promise<string | null> {
  const copie = await copieAvantReinitialisation(boutiqueId, boutiqueNom, null).catch(() => null);
  await effacerDonneesLocales("complet");
  await ecrireEtat(boutiqueId, { generation: generationServeur, attente: null });
  return copie;
}

/**
 * Point d'entrée de l'écran (même forme que le canal IPC du bureau) : réservé au Patron,
 * mot de passe vérifié comme à l'écran de verrouillage (en ligne, ou sans internet).
 */
export async function reinitialiserBoutique(
  session: { username: string; boutiqueId: string; boutiqueNom: string; role: string },
  niveau: NiveauReinitialisation,
  motDePasse: string,
): Promise<{ succes: true; resultat: EtatReinitialisation & { copie: string | null } } | { succes: false; message: string }> {
  try {
    if (session.role !== "Patron") throw new ReinitialisationInterditeError("Seul le Patron peut réinitialiser la boutique.");
    const { connexion } = await import("../api/auth");
    const verification = await connexion(session.username, motDePasse);
    if (!verification.succes) return verification;
    if (verification.resultat.boutiqueId !== session.boutiqueId) throw new Error("Mot de passe incorrect.");
    const { lireConfigReseau } = await import("./reseauConfig");
    const resultat = await reinitialiserLocalement({
      boutiqueId: session.boutiqueId,
      boutiqueNom: session.boutiqueNom,
      role: verification.resultat.role,
      niveau,
      estCaisse: lireConfigReseau().role === "caisse",
      motDePasse,
    });
    return { succes: true, resultat };
  } catch (erreur) {
    return { succes: false, message: erreur instanceof Error ? erreur.message : "Réinitialisation impossible." };
  }
}
