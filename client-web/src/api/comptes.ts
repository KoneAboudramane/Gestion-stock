import { listerTout, obtenirLigne } from "../db/helpers";
import { desactiverCompteLocal, memoriserCompteVendeur } from "./authHorsLigne";
import { ErreurApi, apiFetch, executerEnSecurite, extraireMessageErreur, type ResultatEcriture } from "./transport";
import { dateDuJourSure, droitOption } from "../services/abonnement";

/**
 * Mémorise sur cet appareil un compte que le patron vient de créer ou de
 * modifier (réseau de la boutique : le poste principal le transmet aux caisses).
 * Jamais bloquant : l'opération en ligne a déjà réussi.
 */
async function memoriserCompteDepuisServeur(utilisateur: UtilisateurResume, motDePasse: string | null): Promise<void> {
  try {
    const boutique = (await listerTout("boutiques"))[0];
    if (!boutique) return;
    const roles = utilisateur.role ? await listerRoles() : null;
    const role = roles?.succes ? roles.resultat.find((r) => String(r.id) === String(utilisateur.role)) : undefined;
    const depot = utilisateur.depot ? await obtenirLigne("depots", utilisateur.depot) : undefined;
    await memoriserCompteVendeur(utilisateur.username, motDePasse, {
      utilisateurId: String(utilisateur.id),
      username: utilisateur.username,
      boutiqueId: boutique.id,
      boutiqueNom: boutique.nom,
      role: role?.nom ?? "",
      permissions: role?.permissions ?? {},
      depotId: utilisateur.depot,
      depotNom: depot?.nom ?? null,
      // Allumé ET droit à l'option En ligne (calcul hors ligne, voir services/abonnement.ts).
      synchroAutorisee: Boolean(boutique.synchro_autorisee) && droitOption(boutique, "en_ligne", dateDuJourSure()),
      codeVendeur: utilisateur.code_vendeur || undefined,
    });
  } catch {
    // cache illisible ou base pas prête : le vendeur se connectera une fois en ligne
  }
}

// --- Rôles ---

export interface RoleResume {
  id: string;
  nom: string;
  permissions: Record<string, boolean>;
}

export function listerRoles(): Promise<ResultatEcriture<RoleResume[]>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/roles/");
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

export function modifierRole(id: string, permissions: Record<string, boolean>): Promise<ResultatEcriture<RoleResume>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch(`/roles/${id}/`, {
      method: "PATCH",
      body: JSON.stringify({ permissions }),
    });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

export function creerRole(nom: string, permissions: Record<string, boolean>): Promise<ResultatEcriture<RoleResume>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/roles/", {
      method: "POST",
      body: JSON.stringify({ nom, permissions }),
    });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

export function renommerRole(id: string, nom: string): Promise<ResultatEcriture<RoleResume>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch(`/roles/${id}/`, {
      method: "PATCH",
      body: JSON.stringify({ nom }),
    });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

export function supprimerRole(id: string): Promise<ResultatEcriture<void>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch(`/roles/${id}/`, { method: "DELETE" });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
  });
}

/** Carte « Abonnement » : historique des périodes et où payer (GET /boutique/abonnement/). */
export interface AbonnementDetail {
  historique: {
    date: string;
    nature: string;
    nature_libelle: string;
    /** Option payante concernée (vide : la formule). */
    option?: string;
    option_libelle?: string;
    formule: string;
    date_debut: string;
    date_fin: string | null;
    montant: string;
    mode_libelle: string;
    reference: string;
  }[];
  demandes: {
    date: string;
    formule: string;
    option?: string;
    option_libelle?: string;
    duree_libelle: string;
    montant: string;
    mode_libelle: string;
    reference: string;
    /** Numéro qui a payé (vide : déclaration d'une appli pas à jour). */
    numero_payeur?: string;
    statut: "en_attente" | "validee" | "rejetee";
    statut_libelle: string;
    motif_rejet: string;
  }[];
  /** Vide tant que l'administrateur n'a pas saisi ses prix. */
  /** Devise ISO de l'abonnement (pays de la boutique) : XOF, XAF… */
  devise_abonnement?: string;
  tarifs: { formule: string; formule_libelle: string; duree_mois: number; prix: string; remise: string }[];
  /** Options payantes (formule Essentiel ; comprises dans Pro) : prix et état pour cette boutique. */
  tarifs_options?: { option: string; option_libelle: string; duree_mois: number; prix: string; remise: string }[];
  options?: Record<
    string,
    {
      libelle: string;
      droit: boolean;
      source: "pro" | "payee" | "suit" | "exception" | null;
      fin: string | null;
      suit: boolean;
      exception: boolean;
    }
  >;
  renouvellement: { numeros: { operateur: string; numero: string }[]; whatsapp: string; instructions: string };
  /** Téléphone de l\'utilisateur, pour pré-remplir « Numéro qui a payé ». */
  telephone_payeur?: string;
}

/** « J'ai payé » : paiement Mobile Money déclaré, à valider par l'administrateur. */
export interface DeclarationPaiementAbonnement {
  formule: string;
  /** Vide : l'abonnement ; sinon une option payante (en_ligne, reseau, mobile). */
  option?: string;
  dureeMois: number;
  montant: number;
  mode: string;
  reference: string;
  /** Numéro Mobile Money qui a envoyé l'argent. */
  numeroPayeur?: string;
}

export function abonnementBoutique(): Promise<ResultatEcriture<AbonnementDetail>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/boutique/abonnement/");
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

// --- Paiement en ligne de l'abonnement (paiements.PaiementEnLigne côté serveur) ---

export interface PaiementEnLigneResume {
  reference: string;
  statut: "en_attente" | "reussi" | "echoue";
  statut_libelle: string;
  formule: string;
  option: string;
  duree_mois: number;
  montant: string;
  devise: string;
  moyen: string;
  numero_payeur: string;
  url_paiement: string;
  message: string;
  date: string;
  date_confirmation: string | null;
}

export interface EtatPaiementEnLigne {
  /** Bouton « Payer en ligne » affiché (prestataire actif et tarifs saisis pour la devise). */
  disponible: boolean;
  prestataire: string;
  /** Simulateur de développement : aucun argent réel. */
  simulation: boolean;
  devise: string;
  formule: string;
  /** Téléphone de l'utilisateur, pour pré-remplir le numéro Mobile Money (modifiable). */
  telephone_payeur: string;
  tarifs: AbonnementDetail["tarifs"];
  tarifs_options: NonNullable<AbonnementDetail["tarifs_options"]>;
  options: NonNullable<AbonnementDetail["options"]>;
  paiements: PaiementEnLigneResume[];
}

export interface ChoixPaiementEnLigne {
  formule?: string;
  option?: string;
  dureeMois: number;
  /** La carte se saisit sur la page du prestataire ; le numéro n'est demandé que pour Mobile Money. */
  moyen: "mobile_money" | "carte";
  numero: string;
}

export function etatPaiementEnLigne(): Promise<ResultatEcriture<EtatPaiementEnLigne>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/paiements/abonnement/");
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

export function ouvrirPaiementEnLigne(choix: ChoixPaiementEnLigne): Promise<ResultatEcriture<PaiementEnLigneResume>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/paiements/abonnement/", {
      method: "POST",
      body: JSON.stringify({ formule: choix.formule ?? "", option: choix.option ?? "", duree_mois: choix.dureeMois, moyen: choix.moyen, numero: choix.numero }),
    });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

export function statutPaiementEnLigne(reference: string): Promise<ResultatEcriture<PaiementEnLigneResume>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch(`/paiements/abonnement/${encodeURIComponent(reference)}/`);
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

export function declarerPaiementAbonnement(declaration: DeclarationPaiementAbonnement): Promise<ResultatEcriture<void>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/boutique/abonnement/demandes/", {
      method: "POST",
      body: JSON.stringify({
        formule: declaration.formule,
        ...(declaration.option ? { option: declaration.option } : {}),
        duree_mois: declaration.dureeMois,
        montant: declaration.montant,
        mode: declaration.mode,
        reference: declaration.reference,
        numero_payeur: declaration.numeroPayeur ?? "",
      }),
    });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
  });
}

// --- Utilisateurs ---

export interface UtilisateurResume {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  telephone: string;
  role: string | null;
  depot: string | null;
  /** Abréviation dans les numéros de ses documents (VTE-20261002-AKO-0001). */
  code_vendeur: string;
  is_active: boolean;
  date_joined: string;
}

export function listerUtilisateurs(): Promise<ResultatEcriture<UtilisateurResume[]>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/utilisateurs/");
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

/** Noms des comptes de la boutique (lisible par tout membre, voir comptes/views.py::annuaire). */
export function annuaireUtilisateurs(): Promise<ResultatEcriture<{ id: number; nom: string }[]>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/utilisateurs/annuaire/");
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    return reponse.json();
  });
}

export interface ParametresCreationUtilisateur {
  username: string;
  password: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  telephone?: string;
  roleId?: string | null;
  depotId?: string | null;
}

export function creerUtilisateur(
  params: ParametresCreationUtilisateur,
): Promise<ResultatEcriture<UtilisateurResume>> {
  return executerEnSecurite(async () => {
    const reponse = await apiFetch("/utilisateurs/", {
      method: "POST",
      body: JSON.stringify({
        username: params.username,
        password: params.password,
        first_name: params.firstName ?? "",
        last_name: params.lastName ?? "",
        email: params.email ?? "",
        telephone: params.telephone ?? "",
        role: params.roleId ?? null,
        depot: params.depotId ?? null,
      }),
    });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    const utilisateur = (await reponse.json()) as UtilisateurResume;
    await memoriserCompteDepuisServeur(utilisateur, params.password);
    return utilisateur;
  });
}

export interface ChampsUtilisateur {
  roleId?: string | null;
  depotId?: string | null;
  isActive?: boolean;
  password?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  telephone?: string;
  codeVendeur?: string;
}

export function modifierUtilisateur(
  id: number,
  champs: ChampsUtilisateur,
): Promise<ResultatEcriture<UtilisateurResume>> {
  return executerEnSecurite(async () => {
    const corps: Record<string, unknown> = {};
    if (champs.roleId !== undefined) corps.role = champs.roleId;
    if (champs.depotId !== undefined) corps.depot = champs.depotId;
    if (champs.codeVendeur !== undefined) corps.code_vendeur = champs.codeVendeur;
    if (champs.isActive !== undefined) corps.is_active = champs.isActive;
    if (champs.password) corps.password = champs.password;
    if (champs.firstName !== undefined) corps.first_name = champs.firstName;
    if (champs.lastName !== undefined) corps.last_name = champs.lastName;
    if (champs.email !== undefined) corps.email = champs.email;
    if (champs.telephone !== undefined) corps.telephone = champs.telephone;

    const reponse = await apiFetch(`/utilisateurs/${id}/`, {
      method: "PATCH",
      body: JSON.stringify(corps),
    });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    const utilisateur = (await reponse.json()) as UtilisateurResume;
    if (utilisateur && utilisateur.is_active === false) desactiverCompteLocal(utilisateur.username);
    else if (utilisateur) await memoriserCompteDepuisServeur(utilisateur, champs.password ?? null);
    return utilisateur;
  });
}

export function supprimerUtilisateur(id: number): Promise<ResultatEcriture<void>> {
  return executerEnSecurite(async () => {
    const liste = await listerUtilisateurs();
    const username = liste.succes ? liste.resultat.find((u) => u.id === id)?.username : undefined;
    const reponse = await apiFetch(`/utilisateurs/${id}/`, { method: "DELETE" });
    if (!reponse.ok) throw new ErreurApi(await extraireMessageErreur(reponse));
    if (username) desactiverCompteLocal(username);
  });
}
