import { ouvrirBaseDeDonnees } from "../db";
import { dateVenteDe, ecrireLigne, maintenant, obtenirLigne, suiviSyncNeuf } from "../db/helpers";
import type { ClientLocal, CreditLocal, EcheanceCreditLocale, PaiementCreditLocal } from "../db/schema";
import { calculerEcheances, erreurTranches, type EcheanceDetail } from "./echeancier";
import { ajouterMouvementCompteClient, soldeCompteClient } from "./comptesTiers";
import { enregistrerMouvement } from "./tresorerie";

/**
 * Port navigateur de client-electron/electron/services/clients.ts : un Credit
 * naît uniquement d'une vente à crédit (cf. services/ventes.ts::creerVente),
 * pas de création ici. Contrairement à fournisseurs.DetteFournisseur, chaque
 * règlement laisse une trace (PaiementCredit), pas seulement une mutation
 * du solde.
 */

export class ErreurClient extends Error {}

export type StatutCredit = "en_cours" | "solde";

// --- Clients ---

export interface ClientDetailResume {
  id: string;
  nom: string;
  telephone: string;
  adresse: string;
  estPermanent: boolean;
  soldeCredit: number;
  /** Ventes non annulées du client : total, nombre, date de la plus récente. */
  totalAchats: number;
  nombreAchats: number;
  dernierAchat: string | null;
  dateCreation: string;
}

async function soldeCreditClient(db: Awaited<ReturnType<typeof ouvrirBaseDeDonnees>>, clientId: string): Promise<number> {
  const credits = await db.getAllFromIndex("credits", "client_id", clientId);
  return credits.filter((c) => !c.supprime && c.statut === "en_cours").reduce((somme, c) => somme + c.solde, 0);
}

/**
 * Le répertoire clients n'affiche que les clients permanents — les clients
 * occasionnels (saisis à la volée pour une vente à crédit) n'y figurent
 * jamais, ils ne sont visibles que via le carnet de crédit (listerCredits)
 * tant que leur solde n'est pas soldé.
 */
export async function listerClientsDetail(boutiqueId: string, terme = ""): Promise<ClientDetailResume[]> {
  const db = await ouvrirBaseDeDonnees();
  const clients = (await db.getAllFromIndex("clients", "boutique_id", boutiqueId)).filter(
    (c) => !c.supprime && c.est_permanent === 1,
  );
  const motif = terme.trim().toLowerCase();
  const filtres = motif
    ? clients.filter((c) => c.nom.toLowerCase().includes(motif) || c.telephone.toLowerCase().includes(motif))
    : clients;

  const ventes = (await db.getAllFromIndex("ventes", "boutique_id", boutiqueId)).filter(
    (v) => !v.supprime && v.statut !== "annulee" && v.client_id,
  );
  const resultat: ClientDetailResume[] = [];
  for (const c of filtres) {
    const siennes = ventes.filter((v) => v.client_id === c.id);
    resultat.push({
      id: c.id,
      nom: c.nom,
      telephone: c.telephone,
      adresse: c.adresse,
      estPermanent: c.est_permanent === 1,
      soldeCredit: await soldeCreditClient(db, c.id),
      totalAchats: siennes.reduce((t, v) => t + Number(v.total_net), 0),
      nombreAchats: siennes.length,
      dernierAchat: siennes.reduce<string | null>((d, v) => (!d || dateVenteDe(v) > d ? dateVenteDe(v) : d), null),
      dateCreation: c.date_creation,
    });
  }
  return resultat.sort((a, b) => a.nom.localeCompare(b.nom));
}

/**
 * Contrairement à listerClientsDetail, n'importe quel client (permanent ou
 * occasionnel) peut être récupéré ici — nécessaire pour afficher/modifier ses
 * informations depuis le carnet de crédit, où figurent aussi des clients de
 * passage absents du répertoire principal.
 */
export async function obtenirClient(id: string): Promise<ClientDetailResume | undefined> {
  const db = await ouvrirBaseDeDonnees();
  const c = await db.get("clients", id);
  if (!c || c.supprime) return undefined;
  const siennes = (await db.getAllFromIndex("ventes", "boutique_id", c.boutique_id)).filter(
    (v) => !v.supprime && v.statut !== "annulee" && v.client_id === c.id,
  );
  return {
    id: c.id,
    nom: c.nom,
    telephone: c.telephone,
    adresse: c.adresse,
    estPermanent: c.est_permanent === 1,
    soldeCredit: await soldeCreditClient(db, c.id),
    totalAchats: siennes.reduce((t, v) => t + Number(v.total_net), 0),
    nombreAchats: siennes.length,
    dernierAchat: siennes.reduce<string | null>((d, v) => (!d || dateVenteDe(v) > d ? dateVenteDe(v) : d), null),
    dateCreation: c.date_creation,
  };
}

export async function creerClient(
  boutiqueId: string,
  nom: string,
  telephone = "",
  adresse = "",
  estPermanent = true,
): Promise<string> {
  if (!nom.trim()) throw new ErreurClient("Le nom du client est obligatoire.");
  const id = crypto.randomUUID();
  const client: ClientLocal = {
    id,
    boutique_id: boutiqueId,
    nom: nom.trim(),
    telephone,
    adresse,
    est_permanent: estPermanent ? 1 : 0,
    ...suiviSyncNeuf(),
  };
  await ecrireLigne("clients", client);
  return id;
}

export async function modifierClient(
  id: string,
  champs: Partial<{ nom: string; telephone: string; adresse: string }>,
): Promise<void> {
  const client = await obtenirLigne("clients", id);
  if (!client) throw new ErreurClient("Client introuvable.");
  await ecrireLigne("clients", {
    ...client,
    nom: champs.nom ?? client.nom,
    telephone: champs.telephone ?? client.telephone,
    adresse: champs.adresse ?? client.adresse,
    date_modification: maintenant(),
    synchronise: 0,
  });
}

export async function supprimerClient(id: string): Promise<void> {
  const client = await obtenirLigne("clients", id);
  if (!client) return;
  await ecrireLigne("clients", { ...client, supprime: 1, synchronise: 0, date_modification: maintenant() });
}

// --- Crédits ---

export interface CreditResume {
  id: string;
  clientId: string;
  clientNom: string;
  clientEstPermanent: boolean;
  /** Pour la relance WhatsApp depuis la liste des crédits. */
  clientTelephone: string;
  venteId: string | null;
  venteNumero: string | null;
  montant: number;
  montantPaye: number;
  solde: number;
  echeance: string | null;
  statut: StatutCredit;
  dateCreation: string;
  /** Première tranche pas encore réglée de son échéancier (null s'il n'y en a pas). */
  prochaineEcheance: { date: string; reste: number; enRetard: boolean } | null;
}

export async function listerCredits(boutiqueId: string, clientId?: string, statut?: StatutCredit): Promise<CreditResume[]> {
  const db = await ouvrirBaseDeDonnees();
  const clients = await db.getAllFromIndex("clients", "boutique_id", boutiqueId);
  const clientsParId = new Map(clients.map((c) => [c.id, c]));

  let credits: CreditLocal[];
  if (clientId) {
    credits = await db.getAllFromIndex("credits", "client_id", clientId);
  } else {
    credits = (await db.getAll("credits")).filter((cr) => clientsParId.has(cr.client_id));
  }
  credits = credits.filter((cr) => !cr.supprime);
  if (statut) credits = credits.filter((cr) => cr.statut === statut);

  const resultat: CreditResume[] = [];
  for (const cr of credits) {
    const client = clientsParId.get(cr.client_id);
    const vente = cr.vente_id ? await db.get("ventes", cr.vente_id) : undefined;
    resultat.push({
      id: cr.id,
      clientId: cr.client_id,
      clientNom: client?.nom ?? "",
      clientEstPermanent: client?.est_permanent === 1,
      clientTelephone: client?.telephone ?? "",
      venteId: cr.vente_id,
      venteNumero: vente?.numero ?? null,
      montant: cr.montant,
      montantPaye: cr.montant_paye,
      solde: cr.solde,
      echeance: cr.echeance,
      statut: cr.statut,
      dateCreation: cr.date_creation,
      prochaineEcheance: null,
    });
  }
  for (const c of resultat) {
    if (c.statut !== "en_cours") continue;
    const prochaine = (await echeancierCredit(c.id)).find((e) => e.statut !== "payee");
    if (prochaine) {
      c.prochaineEcheance = {
        date: prochaine.dateEcheance,
        reste: prochaine.montant - prochaine.couvert,
        enRetard: prochaine.statut === "en_retard",
      };
    }
  }
  return resultat.sort((a, b) => b.dateCreation.localeCompare(a.dateCreation));
}

export interface PaiementCreditDetail {
  id: string;
  montant: number;
  mode: string;
  dateCreation: string;
  utilisateurId: string | null;
}

export interface CreditDetail extends CreditResume {
  paiements: PaiementCreditDetail[];
}

export async function obtenirCredit(id: string): Promise<CreditDetail | undefined> {
  const db = await ouvrirBaseDeDonnees();
  const cr = await db.get("credits", id);
  if (!cr || cr.supprime) return undefined;
  const client = await db.get("clients", cr.client_id);
  const vente = cr.vente_id ? await db.get("ventes", cr.vente_id) : undefined;
  const paiements = (await db.getAllFromIndex("paiements_credit", "credit_id", id)).filter((p) => !p.supprime);

  return {
    id: cr.id,
    clientId: cr.client_id,
    clientNom: client?.nom ?? "",
    clientEstPermanent: client?.est_permanent === 1,
    clientTelephone: client?.telephone ?? "",
    venteId: cr.vente_id,
    venteNumero: vente?.numero ?? null,
    montant: cr.montant,
    montantPaye: cr.montant_paye,
    solde: cr.solde,
    echeance: cr.echeance,
    statut: cr.statut,
    dateCreation: cr.date_creation,
    prochaineEcheance: null,
    paiements: paiements
      .map((p) => ({ id: p.id, montant: p.montant, mode: p.mode, dateCreation: p.date_creation, utilisateurId: p.utilisateur_id ?? null }))
      .sort((a, b) => b.dateCreation.localeCompare(a.dateCreation)),
  };
}

/** Miroir exact de clients/services.py::rembourser_credit. */
export async function rembourserCredit(
  creditId: string,
  montant: number,
  mode = "",
  depotId: string | null = null,
  utilisateurId: string | null = null,
): Promise<void> {
  const db = await ouvrirBaseDeDonnees();
  const credit = await db.get("credits", creditId);
  if (!credit) throw new ErreurClient("Crédit introuvable.");
  if (montant <= 0) {
    throw new ErreurClient("Le montant remboursé doit être strictement positif.");
  }
  if (montant > credit.solde) {
    throw new ErreurClient("Le montant remboursé ne peut pas dépasser le solde restant.");
  }
  if (mode === "compte_client" && montant > (await soldeCompteClient(credit.client_id))) {
    throw new ErreurClient("Le compte du client ne suffit pas.");
  }

  const paiementId = crypto.randomUUID();
  const paiement: PaiementCreditLocal = {
    id: paiementId,
    credit_id: creditId,
    montant,
    mode,
    utilisateur_id: utilisateurId,
    ...suiviSyncNeuf(),
  };
  await db.put("paiements_credit", paiement);
  if (mode === "compte_client") {
    await ajouterMouvementCompteClient({
      clientId: credit.client_id,
      type: "utilisation",
      montant,
      creditId,
      venteId: credit.vente_id,
      utilisateurId,
      motif: "Règlement de crédit",
    });
  }

  const nouveauMontantPaye = credit.montant_paye + montant;
  const nouveauSolde = credit.solde - montant;
  await db.put("credits", {
    ...credit,
    montant_paye: nouveauMontantPaye,
    solde: nouveauSolde,
    statut: nouveauSolde === 0 ? "solde" : "en_cours",
    synchronise: 0,
    date_modification: maintenant(),
  });

  if (mode === "especes" && depotId) {
    const client = await db.get("clients", credit.client_id);
    await enregistrerMouvement({
      depotId,
      type: "entree",
      categorie: "remboursement_credit",
      montant,
      motif: `Règlement crédit ${client?.nom ?? ""}`,
      utilisateurId,
      referenceType: "clients.PaiementCredit",
      referenceId: paiementId,
    });
  }
}
/** Tranche non réglée d'un crédit en cours (alertes). */
export interface EcheanceCreditEnCours extends EcheanceDetail {
  creditId: string;
  clientNom: string;
  venteNumero: string | null;
}

export async function echeancierCredit(creditId: string): Promise<EcheanceDetail[]> {
  const db = await ouvrirBaseDeDonnees();
  const credit = await db.get("credits", creditId);
  if (!credit) return [];
  const tranches = (await db.getAllFromIndex("echeances_credit", "credit_id", creditId))
    .filter((e) => !e.supprime)
    .map((e) => ({ id: e.id, dateEcheance: e.date_echeance, montant: Number(e.montant) }));
  return calculerEcheances({ montant: Number(credit.montant), montantPaye: Number(credit.montant_paye) }, tranches);
}

/**
 * (Re)planifie l'échéancier d'un crédit : les tranches déjà réglées sont
 * gardées, les autres retirées ; les nouvelles couvrent le reste dû.
 */
export async function planifierEcheancierCredit(
  creditId: string,
  tranches: { dateEcheance: string; montant: number }[],
): Promise<void> {
  const db = await ouvrirBaseDeDonnees();
  const credit = await db.get("credits", creditId);
  if (!credit) throw new ErreurClient("Crédit introuvable.");
  if (credit.statut !== "en_cours") throw new ErreurClient("Ce crédit est déjà soldé.");
  const erreur = erreurTranches(tranches, Number(credit.solde));
  if (erreur) throw new ErreurClient(erreur);
  const instant = maintenant();
  for (const e of (await echeancierCredit(creditId)).filter((x) => x.statut !== "payee")) {
    const ligne = await db.get("echeances_credit", e.id);
    if (ligne) await ecrireLigne("echeances_credit", { ...ligne, supprime: 1, synchronise: 0, date_modification: instant });
  }
  for (const t of tranches) {
    const echeance: EcheanceCreditLocale = {
      id: crypto.randomUUID(),
      credit_id: creditId,
      date_echeance: t.dateEcheance,
      montant: Math.round(t.montant * 100) / 100,
      ...suiviSyncNeuf(),
    };
    await ecrireLigne("echeances_credit", echeance);
  }
}

/** Tranches non réglées des crédits en cours de la boutique (alertes). */
export async function echeancesCreditsEnCours(boutiqueId: string): Promise<EcheanceCreditEnCours[]> {
  const resultat: EcheanceCreditEnCours[] = [];
  for (const c of await listerCredits(boutiqueId, undefined, "en_cours")) {
    for (const e of await echeancierCredit(c.id)) {
      if (e.statut !== "payee") resultat.push({ ...e, creditId: c.id, clientNom: c.clientNom, venteNumero: c.venteNumero });
    }
  }
  return resultat;
}

/** Total des règlements de crédits clients depuis une date ISO. */
export interface RemboursementClient {
  id: string;
  creditId: string;
  clientNom: string;
  venteNumero: string | null;
  montant: number;
  mode: string;
  dateCreation: string;
  utilisateurId: string | null;
}

/** Tous les remboursements reçus sur les crédits clients de la boutique, du plus récent au plus ancien. */
export async function listerRemboursementsClients(boutiqueId: string): Promise<RemboursementClient[]> {
  const db = await ouvrirBaseDeDonnees();
  const resultat: RemboursementClient[] = [];
  for (const c of await listerCredits(boutiqueId)) {
    for (const p of await db.getAllFromIndex("paiements_credit", "credit_id", c.id)) {
      if (p.supprime) continue;
      resultat.push({
        id: p.id,
        creditId: c.id,
        clientNom: c.clientNom,
        venteNumero: c.venteNumero,
        montant: Number(p.montant),
        mode: p.mode,
        dateCreation: p.date_creation,
        utilisateurId: p.utilisateur_id != null ? String(p.utilisateur_id) : null,
      });
    }
  }
  return resultat.sort((a, b) => b.dateCreation.localeCompare(a.dateCreation));
}

export async function montantRegleCreditsDepuis(boutiqueId: string, depuis: string): Promise<number> {
  const db = await ouvrirBaseDeDonnees();
  let total = 0;
  for (const c of await listerCredits(boutiqueId)) {
    for (const p of await db.getAllFromIndex("paiements_credit", "credit_id", c.id)) {
      if (!p.supprime && p.date_creation >= depuis) total += Number(p.montant);
    }
  }
  return total;
}
