import { URL_BASE_API } from "../config";
import { appelerAvecDelai } from "./sync";
import type { Session } from "./auth";

/**
 * comptes.Utilisateur / comptes.Role sont explicitement hors synchro
 * (synchronisation/registre.py : Utilisateur hérite d'AbstractUser, PK
 * entière Django, pas UUID — incompatible avec le mécanisme générique).
 * Ces opérations appellent donc l'API Django en direct, contrairement à tout
 * le reste de ce client qui n'écrit que dans la base locale.
 */

export class ErreurComptes extends Error {}

async function extraireMessageErreur(reponse: Response): Promise<string> {
  try {
    const corps = await reponse.json();
    const premiereValeur = Object.values(corps as Record<string, unknown>)[0];
    const message = Array.isArray(premiereValeur) ? premiereValeur[0] : premiereValeur;
    if (typeof message === "string") return message;
  } catch {
    // corps non-JSON ou vide : on retombe sur le message générique ci-dessous
  }
  return `HTTP ${reponse.status}`;
}

function entetes(session: Session): HeadersInit {
  return { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}` };
}

// --- Rôles ---

export interface RoleResume {
  id: string;
  nom: string;
  permissions: Record<string, boolean>;
}

export async function listerRoles(session: Session): Promise<RoleResume[]> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/roles/`, { headers: entetes(session) });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
}

export async function modifierRole(
  session: Session,
  id: string,
  permissions: Record<string, boolean>,
): Promise<RoleResume> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/roles/${id}/`, {
    method: "PATCH",
    headers: entetes(session),
    body: JSON.stringify({ permissions }),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
}

export async function creerRole(
  session: Session,
  nom: string,
  permissions: Record<string, boolean>,
): Promise<RoleResume> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/roles/`, {
    method: "POST",
    headers: entetes(session),
    body: JSON.stringify({ nom, permissions }),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
}

export async function renommerRole(session: Session, id: string, nom: string): Promise<RoleResume> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/roles/${id}/`, {
    method: "PATCH",
    headers: entetes(session),
    body: JSON.stringify({ nom }),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
}

export async function supprimerRole(session: Session, id: string): Promise<void> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/roles/${id}/`, {
    method: "DELETE",
    headers: entetes(session),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
}

/** Carte « Abonnement » : historique des périodes et où payer (GET /boutique/abonnement/). */
export interface AbonnementDetail {
  historique: {
    date: string;
    nature: string;
    nature_libelle: string;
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

export async function abonnementBoutique(session: Session): Promise<AbonnementDetail> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/boutique/abonnement/`, { headers: entetes(session) });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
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
  tarifs_options: unknown[];
  options: Record<string, unknown>;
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

export async function etatPaiementEnLigne(session: Session): Promise<EtatPaiementEnLigne> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/paiements/abonnement/`, { headers: entetes(session) });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return (await reponse.json()) as EtatPaiementEnLigne;
}

export async function ouvrirPaiementEnLigne(session: Session, choix: ChoixPaiementEnLigne): Promise<PaiementEnLigneResume> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/paiements/abonnement/`, {
    method: "POST",
    headers: entetes(session),
    body: JSON.stringify({ formule: choix.formule ?? "", option: choix.option ?? "", duree_mois: choix.dureeMois, moyen: choix.moyen, numero: choix.numero }),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return (await reponse.json()) as PaiementEnLigneResume;
}

export async function statutPaiementEnLigne(session: Session, reference: string): Promise<PaiementEnLigneResume> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/paiements/abonnement/${encodeURIComponent(reference)}/`, {
    headers: entetes(session),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return (await reponse.json()) as PaiementEnLigneResume;
}

export async function declarerPaiementAbonnement(
  session: Session,
  declaration: DeclarationPaiementAbonnement,
): Promise<void> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/boutique/abonnement/demandes/`, {
    method: "POST",
    headers: entetes(session),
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
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
}

// --- Réseau de la boutique : demande d'activation à l'administrateur ---

export interface EtatDemandeReseau {
  reseau_autorise: boolean;
  /** Date de la demande en attente, sinon null. */
  demande_en_attente: string | null;
  /** Numéro WhatsApp de l'administrateur (ReglagesPlateforme), vide s'il n'est pas saisi. */
  whatsapp: string;
}

export async function etatDemandeReseau(session: Session): Promise<EtatDemandeReseau> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/boutique/reseau/`, { headers: entetes(session) });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
}

export async function demanderActivationReseau(session: Session, note: string): Promise<EtatDemandeReseau> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/boutique/reseau/`, {
    method: "POST",
    headers: entetes(session),
    body: JSON.stringify({ note }),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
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

export async function listerUtilisateurs(session: Session): Promise<UtilisateurResume[]> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/utilisateurs/`, { headers: entetes(session) });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
}

/** Noms des comptes de la boutique (lisible par tout membre, voir comptes/views.py::annuaire). */
export async function annuaireUtilisateurs(session: Session): Promise<{ id: number; nom: string }[]> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/utilisateurs/annuaire/`, { headers: entetes(session) });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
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

export async function creerUtilisateur(
  session: Session,
  params: ParametresCreationUtilisateur,
): Promise<UtilisateurResume> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/utilisateurs/`, {
    method: "POST",
    headers: entetes(session),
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
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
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

export async function modifierUtilisateur(
  session: Session,
  id: number,
  champs: ChampsUtilisateur,
): Promise<UtilisateurResume> {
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

  const reponse = await appelerAvecDelai(`${URL_BASE_API}/utilisateurs/${id}/`, {
    method: "PATCH",
    headers: entetes(session),
    body: JSON.stringify(corps),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
  return reponse.json();
}

export async function supprimerUtilisateur(session: Session, id: number): Promise<void> {
  const reponse = await appelerAvecDelai(`${URL_BASE_API}/utilisateurs/${id}/`, {
    method: "DELETE",
    headers: entetes(session),
  });
  if (!reponse.ok) throw new ErreurComptes(await extraireMessageErreur(reponse));
}
