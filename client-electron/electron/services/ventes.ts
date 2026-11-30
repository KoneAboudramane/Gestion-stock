import { randomUUID } from "node:crypto";

import { dansUneTransaction, executer, tousLesResultats, unResultat } from "../db/helpers";
import { sauvegarder } from "../db/index";
import { prochainNumero } from "./numerotation";
import { verifierAbonnementActif } from "./abonnement";
import { appliquerMouvement, destockageActif, terminerDestockageSiEpuise } from "./stock";
import { ajouterMouvementCompteClient, soldeCompteClient } from "./comptesTiers";
import { enregistrerMouvement } from "./tresorerie";

/**
 * Miroir de ventes/services.py::creer_vente (Django, Étape 4) : coût figé au
 * moment de la vente, montants arrondis à l'unité FCFA, somme des paiements
 * = total net, sortie de stock par ligne, créance si vente à crédit.
 */

export type StatutVente = "payee" | "credit" | "annulee";
export type ModePaiement = "especes" | "mobile_money" | "credit" | "compte_client";
export type OperateurMobileMoney = "orange_money" | "mtn_money" | "moov_money" | "wave";

export class ErreurVente extends Error {}

export interface LigneVenteEntree {
  varianteId: string;
  quantite: number;
  prixUnitaire?: number;
  remise?: number;
}

export interface PaiementEntree {
  mode: ModePaiement;
  operateur?: OperateurMobileMoney | "";
  montant: number;
}

export interface ParametresVente {
  boutiqueId: string;
  depotId: string;
  utilisateurId: string | null;
  clientId?: string | null;
  statut: StatutVente;
  lignes: LigneVenteEntree[];
  paiements: PaiementEntree[];
  remiseGlobale?: number;
  /** Livraison d'une commande client : la commande est mise à jour dans la même transaction. */
  commandeClientId?: string | null;
  /**
   * Vente faite pendant une coupure de courant, saisie après coup : moment
   * réel de la vente (ISO). Droit « saisir_vente_differee » vérifié par l'écran.
   */
  dateVente?: string | null;
}

// --- Vente faite pendant une coupure, saisie après coup (miroir de ventes/services.py) ---
// 7 jours en arrière au plus, jamais dans le futur. Compte au jour réel dans
// les rapports et la comptabilité ; numéro du jour de saisie. Espèces : caisse
// du jour réel si elle n'a pas été clôturée depuis, sinon caisse du jour de saisie.
export const JOURS_SAISIE_DIFFEREE = 7;
const TOLERANCE_HORLOGE_MS = 5 * 60_000;

export function verifierDateVente(dateVente: string, maintenant = Date.now()): void {
  const instant = Date.parse(dateVente);
  if (Number.isNaN(instant)) throw new ErreurVente("Date de la vente invalide.");
  if (instant > maintenant + TOLERANCE_HORLOGE_MS) {
    throw new ErreurVente("La date de la vente ne peut pas être dans le futur.");
  }
  if (instant < maintenant - JOURS_SAISIE_DIFFEREE * 24 * 3600_000) {
    throw new ErreurVente(`Une vente faite pendant une coupure se saisit dans les ${JOURS_SAISIE_DIFFEREE} jours.`);
  }
}

/** Date de l'entrée d'espèces d'une vente saisie après coup : null = caisse du jour de saisie. */
function dateEntreeCaisse(depotId: string, dateVente: string): string | null {
  const cloture = unResultat<{ id: string }>(
    "SELECT id FROM clotures_caisse WHERE depot_id = ? AND supprime = 0 AND date_creation >= ? LIMIT 1",
    [depotId, dateVente],
  );
  return cloture ? null : dateVente;
}

/** Moment réel d'une vente (alias `v`) : date_vente, ou date_creation pour une ligne pas encore complétée. */
const DATE_VENTE_SQL = "COALESCE(v.date_vente, v.date_creation)";

function jourMois(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export interface VenteCreee {
  id: string;
  numero: string;
  totalBrut: number;
  totalNet: number;
}


export function creerVente(params: ParametresVente): VenteCreee {
  const {
    boutiqueId,
    depotId,
    utilisateurId,
    clientId = null,
    statut,
    lignes,
    paiements,
    remiseGlobale = 0,
    commandeClientId = null,
  } = params;
  // Date refusée si future ou trop ancienne ; à peu près « maintenant », c'est une vente ordinaire.
  if (params.dateVente) verifierDateVente(params.dateVente);
  const dateVente =
    params.dateVente && Date.parse(params.dateVente) < Date.now() - TOLERANCE_HORLOGE_MS
      ? new Date(params.dateVente).toISOString()
      : null;

  verifierAbonnementActif(boutiqueId);

  if (lignes.length === 0) {
    throw new ErreurVente("Une vente doit contenir au moins une ligne.");
  }
  if (statut === "credit" && !clientId) {
    throw new ErreurVente("Un client est requis pour une vente à crédit.");
  }

  const lignesCalculees = lignes.map((ligne) => {
    const variante = unResultat<{ prix_vente: number; prix_achat: number }>(
      "SELECT prix_vente, prix_achat FROM variantes WHERE id = ?",
      [ligne.varianteId],
    );
    if (!variante) throw new ErreurVente("Variante introuvable.");

    const destockage = destockageActif(ligne.varianteId);
    const prixUnitaire = ligne.prixUnitaire ?? (destockage ? destockage.prixDestockage : Number(variante.prix_vente));
    const remiseLigne = ligne.remise ?? 0;
    const sousTotal = Math.round(ligne.quantite * prixUnitaire - remiseLigne);
    if (sousTotal < 0) {
      throw new ErreurVente("Une remise de ligne ne peut pas rendre le sous-total négatif.");
    }
    return {
      varianteId: ligne.varianteId,
      quantite: ligne.quantite,
      prixUnitaire,
      coutUnitaire: Number(variante.prix_achat),
      remise: remiseLigne,
      sousTotal,
      // Vendue pendant un déstockage : prix normal du moment + lien, pour son bilan.
      prixNormal: destockage ? destockage.prixNormal : null,
      destockageId: destockage ? destockage.id : null,
    };
  });

  const totalBrut = lignesCalculees.reduce((somme, l) => somme + l.sousTotal, 0);
  const totalNet = Math.round(totalBrut - remiseGlobale);
  if (totalNet < 0) {
    throw new ErreurVente("La remise globale ne peut pas rendre le total négatif.");
  }

  const totalPaiements = paiements.reduce((somme, p) => somme + p.montant, 0);
  if (totalPaiements !== totalNet) {
    throw new ErreurVente(
      `La somme des paiements (${totalPaiements}) doit être égale au total net (${totalNet}).`,
    );
  }
  if (paiements.some((p) => p.mode === "mobile_money" && !p.operateur)) {
    throw new ErreurVente("Un opérateur est requis pour un paiement Mobile Money.");
  }
  const montantCompte = paiements.filter((p) => p.mode === "compte_client").reduce((t, p) => t + p.montant, 0);
  if (montantCompte > 0) {
    if (!clientId) throw new ErreurVente("Choisissez le client dont le compte paie.");
    if (montantCompte > soldeCompteClient(clientId)) throw new ErreurVente("Le compte du client ne suffit pas.");
  }

  // Tout ce qui suit écrit en base : enveloppé dans une transaction (comme
  // @transaction.atomic côté Django) pour qu'un stock insuffisant sur une
  // ligne annule TOUTE la vente, pas seulement cette ligne.
  const resultat = dansUneTransaction(() => {
    const numero = prochainNumero("ventes", "VTE", boutiqueId, utilisateurId);
    const venteId = randomUUID();
    const maintenant = new Date().toISOString();

    executer(
      `INSERT INTO ventes
         (id, boutique_id, depot_id, client_id, utilisateur_id, numero, total_brut, remise, total_net, statut,
          commande_client_id, date_vente, saisie_differee, date_creation, date_modification)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        venteId,
        boutiqueId,
        depotId,
        clientId,
        utilisateurId,
        numero,
        totalBrut,
        remiseGlobale,
        totalNet,
        statut,
        commandeClientId,
        dateVente ?? maintenant,
        dateVente ? 1 : 0,
        maintenant,
        maintenant,
      ],
    );
    const dateCaisse = dateVente ? dateEntreeCaisse(depotId, dateVente) : null;
    if (commandeClientId) {
      majLivraisonsCommande(
        commandeClientId,
        lignes.map((l) => ({ varianteId: l.varianteId, quantite: l.quantite })),
        1,
      );
    }

    for (const ligne of lignesCalculees) {
      executer(
        `INSERT INTO lignes_vente
           (id, vente_id, variante_id, quantite, prix_unitaire, cout_unitaire, remise, sous_total,
            prix_normal, destockage_id, date_creation, date_modification)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          venteId,
          ligne.varianteId,
          ligne.quantite,
          ligne.prixUnitaire,
          ligne.coutUnitaire,
          ligne.remise,
          ligne.sousTotal,
          ligne.prixNormal,
          ligne.destockageId,
          maintenant,
          maintenant,
        ],
      );
      appliquerMouvement({
        varianteId: ligne.varianteId,
        depotId,
        type: "sortie",
        quantite: ligne.quantite,
        motif: `Vente ${numero}`,
        utilisateurId,
        referenceType: "ventes.Vente",
        referenceId: venteId,
      });
      if (ligne.destockageId) terminerDestockageSiEpuise(ligne.varianteId);
    }

    for (const paiement of paiements) {
      const paiementId = randomUUID();
      executer(
        "INSERT INTO paiements (id, vente_id, mode, operateur, montant, date_creation, date_modification) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [paiementId, venteId, paiement.mode, paiement.operateur || "", paiement.montant, maintenant, maintenant],
      );
      if (paiement.mode === "especes") {
        const mouvementId = enregistrerMouvement({
          depotId,
          type: "entree",
          categorie: "vente_especes",
          montant: paiement.montant,
          motif: `Vente ${numero}` + (dateVente ? ` du ${jourMois(dateVente)} (saisie après coupure)` : ""),
          utilisateurId,
          referenceType: "ventes.Paiement",
          referenceId: paiementId,
        });
        if (dateCaisse) executer("UPDATE mouvements_caisse SET date_creation = ? WHERE id = ?", [dateCaisse, mouvementId]);
      } else if (paiement.mode === "compte_client" && clientId) {
        ajouterMouvementCompteClient({
          clientId,
          type: "utilisation",
          montant: paiement.montant,
          venteId,
          depotId,
          utilisateurId,
          motif: `Vente ${numero}`,
        });
      }
    }

    if (statut === "credit") {
      const montantCredit = paiements
        .filter((p) => p.mode === "credit")
        .reduce((somme, p) => somme + p.montant, 0);
      if (montantCredit > 0) {
        executer(
          `INSERT INTO credits
             (id, client_id, vente_id, montant, montant_paye, solde, statut, date_creation, date_modification)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [randomUUID(), clientId, venteId, montantCredit, 0, montantCredit, "en_cours", maintenant, maintenant],
        );
      }
    }

    return { id: venteId, numero, totalBrut, totalNet };
  });

  sauvegarder();
  return resultat;
}

/**
 * Livraison (sens 1) ou annulation d'une livraison (sens -1) d'une commande
 * client : ajuste les quantités livrées puis recalcule le statut (à appeler
 * dans la transaction de la vente). Une commande annulée garde son statut.
 */
function majLivraisonsCommande(
  commandeId: string,
  lignes: { varianteId: string; quantite: number }[],
  sens: 1 | -1,
): void {
  const maintenant = new Date().toISOString();
  for (const ligne of lignes) {
    const ligneCommande = unResultat<{ id: string; quantite: number; quantite_livree: number }>(
      `SELECT id, quantite, quantite_livree FROM lignes_commande_client
       WHERE commande_id = ? AND variante_id = ? AND supprime = 0`,
      [commandeId, ligne.varianteId],
    );
    if (!ligneCommande) throw new ErreurVente("Cet article ne fait pas partie de la commande.");
    const livree = Number(ligneCommande.quantite_livree) + sens * ligne.quantite;
    if (livree > Number(ligneCommande.quantite) + 1e-9) {
      throw new ErreurVente("On ne peut pas livrer plus que la quantité commandée.");
    }
    executer(
      "UPDATE lignes_commande_client SET quantite_livree = ?, synchronise = 0, date_modification = ? WHERE id = ?",
      [Math.max(0, livree), maintenant, ligneCommande.id],
    );
  }
  const commande = unResultat<{ statut: string }>("SELECT statut FROM commandes_client WHERE id = ?", [commandeId]);
  if (!commande) throw new ErreurVente("Commande introuvable.");
  if (commande.statut === "annulee") return;
  const etat = unResultat<{ reste: number; livre: number }>(
    `SELECT COALESCE(SUM(MAX(quantite - quantite_livree, 0)), 0) as reste, COALESCE(SUM(quantite_livree), 0) as livre
     FROM lignes_commande_client WHERE commande_id = ? AND supprime = 0`,
    [commandeId],
  )!;
  const statut =
    Number(etat.reste) <= 1e-9
      ? "livree"
      : Number(etat.livre) > 0
        ? "partielle"
        : commande.statut === "partielle" || commande.statut === "livree"
          ? "en_attente"
          : commande.statut;
  executer("UPDATE commandes_client SET statut = ?, synchronise = 0, date_modification = ? WHERE id = ?", [
    statut,
    maintenant,
    commandeId,
  ]);
}

export interface VenteResume {
  id: string;
  numero: string;
  /** Moment réel de la vente (= heure de saisie, sauf vente saisie après une coupure). */
  dateCreation: string;
  /** 1 : vente faite pendant une coupure de courant, saisie après coup (le `dateSaisie`). */
  saisieDifferee: number;
  dateSaisie: string;
  depotNom: string;
  clientNom: string | null;
  statut: StatutVente;
  totalNet: number;
  utilisateurId: string | null;
  nombreArticles: number;
  montantCredit: number;
}

export function listerVentes(
  boutiqueId: string,
  depotId?: string,
  statut?: StatutVente,
  terme = "",
  limite = 100,
  clientId?: string,
): VenteResume[] {
  const conditions = ["v.boutique_id = ?", "v.supprime = 0"];
  const parametres: (string | number)[] = [boutiqueId];
  if (depotId) {
    conditions.push("v.depot_id = ?");
    parametres.push(depotId);
  }
  if (statut) {
    conditions.push("v.statut = ?");
    parametres.push(statut);
  }
  if (terme.trim()) {
    conditions.push("(v.numero LIKE ? OR c.nom LIKE ?)");
    const motif = `%${terme.trim()}%`;
    parametres.push(motif, motif);
  }
  if (clientId) {
    conditions.push("v.client_id = ?");
    parametres.push(clientId);
  }
  parametres.push(limite);

  return tousLesResultats<VenteResume>(
    `SELECT v.id as id, v.numero as numero, ${DATE_VENTE_SQL} as dateCreation,
            COALESCE(v.saisie_differee, 0) as saisieDifferee, v.date_creation as dateSaisie,
            d.nom as depotNom, c.nom as clientNom, v.statut as statut, v.total_net as totalNet,
            v.utilisateur_id as utilisateurId,
            (SELECT COALESCE(SUM(lv.quantite), 0) FROM lignes_vente lv
              WHERE lv.vente_id = v.id AND lv.supprime = 0) as nombreArticles,
            (SELECT COALESCE(SUM(p.montant), 0) FROM paiements p
              WHERE p.vente_id = v.id AND p.supprime = 0 AND p.mode = 'credit') as montantCredit
     FROM ventes v
     JOIN depots d ON d.id = v.depot_id
     LEFT JOIN clients c ON c.id = v.client_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY ${DATE_VENTE_SQL} DESC
     LIMIT ?`,
    parametres,
  );
}

export interface LigneVenteDetail {
  id: string;
  produitNom: string;
  reference: string;
  quantite: number;
  prixUnitaire: number;
  remise: number;
  sousTotal: number;
  prixNormal: number | null;
}

export interface PaiementDetail {
  id: string;
  mode: ModePaiement;
  montant: number;
}

export interface VenteDetail {
  id: string;
  numero: string;
  /** Moment réel de la vente (voir VenteResume). */
  dateCreation: string;
  saisieDifferee: number;
  dateSaisie: string;
  depotNom: string;
  clientNom: string | null;
  statut: StatutVente;
  totalBrut: number;
  remise: number;
  totalNet: number;
  lignes: LigneVenteDetail[];
  paiements: PaiementDetail[];
}

export interface LigneVenteHistorique {
  venteId: string;
  venteNumero: string;
  dateCreation: string;
  clientNom: string | null;
  statut: StatutVente;
  quantite: number;
  prixUnitaire: number;
  sousTotal: number;
}

// Historique produit (toutes variantes confondues) — utilisé par la modale de
// détail produit en Produits.tsx.
export function listerVentesParProduit(produitId: string, limite = 100): LigneVenteHistorique[] {
  return tousLesResultats<LigneVenteHistorique>(
    `SELECT v.id as venteId, v.numero as venteNumero, ${DATE_VENTE_SQL} as dateCreation,
            c.nom as clientNom, v.statut as statut,
            lv.quantite as quantite, lv.prix_unitaire as prixUnitaire, lv.sous_total as sousTotal
     FROM lignes_vente lv
     JOIN variantes va ON va.id = lv.variante_id
     JOIN ventes v ON v.id = lv.vente_id
     LEFT JOIN clients c ON c.id = v.client_id
     WHERE va.produit_id = ? AND lv.supprime = 0 AND v.supprime = 0
     ORDER BY ${DATE_VENTE_SQL} DESC
     LIMIT ?`,
    [produitId, limite],
  );
}

export function obtenirVente(id: string): VenteDetail | undefined {
  const vente = unResultat<Omit<VenteDetail, "lignes" | "paiements">>(
    `SELECT v.id as id, v.numero as numero, ${DATE_VENTE_SQL} as dateCreation,
            COALESCE(v.saisie_differee, 0) as saisieDifferee, v.date_creation as dateSaisie,
            d.nom as depotNom, c.nom as clientNom, c.telephone as clientTelephone, v.statut as statut,
            v.total_brut as totalBrut, v.remise as remise, v.total_net as totalNet,
            v.utilisateur_id as utilisateurId
     FROM ventes v
     JOIN depots d ON d.id = v.depot_id
     LEFT JOIN clients c ON c.id = v.client_id
     WHERE v.id = ? AND v.supprime = 0`,
    [id],
  );
  if (!vente) return undefined;

  const lignes = tousLesResultats<LigneVenteDetail>(
    `SELECT lv.id as id, p.nom as produitNom, va.reference as reference,
            lv.quantite as quantite, lv.prix_unitaire as prixUnitaire,
            lv.remise as remise, lv.sous_total as sousTotal, lv.prix_normal as prixNormal
     FROM lignes_vente lv
     JOIN variantes va ON va.id = lv.variante_id
     JOIN produits p ON p.id = va.produit_id
     WHERE lv.vente_id = ? AND lv.supprime = 0`,
    [id],
  );

  const paiements = tousLesResultats<PaiementDetail>(
    "SELECT id, mode, operateur, montant FROM paiements WHERE vente_id = ? AND supprime = 0",
    [id],
  );

  return { ...vente, lignes, paiements };
}

/**
 * Miroir de ventes/services.py::annuler_vente : recrée le stock consommé par
 * chaque ligne, solde toute créance liée, passe la vente à "annulee". Refuse
 * si déjà annulée.
 */
export function annulerVente(venteId: string, utilisateurId: string | null): void {
  const vente = unResultat<{
    numero: string;
    statut: string;
    depot_id: string;
    client_id: string | null;
    commande_client_id: string | null;
  }>("SELECT numero, statut, depot_id, client_id, commande_client_id FROM ventes WHERE id = ?", [venteId]);
  if (!vente) throw new ErreurVente("Vente introuvable.");
  if (vente.statut === "annulee") {
    throw new ErreurVente("Cette vente est déjà annulée.");
  }

  dansUneTransaction(() => {
    const lignes = tousLesResultats<{ variante_id: string; quantite: number }>(
      "SELECT variante_id, quantite FROM lignes_vente WHERE vente_id = ?",
      [venteId],
    );
    for (const ligne of lignes) {
      appliquerMouvement({
        varianteId: ligne.variante_id,
        depotId: vente.depot_id,
        type: "entree",
        quantite: Number(ligne.quantite),
        motif: `Annulation vente ${vente.numero}`,
        utilisateurId,
        referenceType: "ventes.Vente",
        referenceId: venteId,
      });
    }
    // Livraison d'une commande annulée : ces quantités sont de nouveau à livrer.
    if (vente.commande_client_id) {
      majLivraisonsCommande(
        vente.commande_client_id,
        lignes.map((l) => ({ varianteId: l.variante_id, quantite: Number(l.quantite) })),
        -1,
      );
    }

    const paiementsEspeces = tousLesResultats<{ id: string; montant: number }>(
      "SELECT id, montant FROM paiements WHERE vente_id = ? AND mode = 'especes' AND supprime = 0",
      [venteId],
    );
    for (const paiement of paiementsEspeces) {
      // Seul l'argent réellement entré en caisse en ressort : une vente
      // antérieure à la Trésorerie n'a pas d'entrée, rien à retirer.
      const entreeEnCaisse = unResultat<{ n: number }>(
        `SELECT COUNT(*) as n FROM mouvements_caisse
         WHERE type = 'entree' AND reference_type = 'ventes.Paiement' AND reference_id = ? AND supprime = 0`,
        [paiement.id],
      );
      if (!Number(entreeEnCaisse?.n ?? 0)) continue;
      enregistrerMouvement({
        depotId: vente.depot_id,
        type: "sortie",
        categorie: "vente_especes",
        montant: Number(paiement.montant),
        motif: `Annulation vente ${vente.numero}`,
        utilisateurId,
        referenceType: "ventes.Vente",
        referenceId: venteId,
      });
    }

    // Payé avec le compte du client : l'argent y revient.
    const montantCompte = Number(
      unResultat<{ total: number }>(
        "SELECT COALESCE(SUM(montant), 0) as total FROM paiements WHERE vente_id = ? AND mode = 'compte_client' AND supprime = 0",
        [venteId],
      )?.total ?? 0,
    );
    if (montantCompte > 0 && vente.client_id) {
      ajouterMouvementCompteClient({
        clientId: vente.client_id,
        type: "annulation",
        montant: montantCompte,
        venteId,
        depotId: vente.depot_id,
        utilisateurId,
        motif: `Annulation vente ${vente.numero}`,
      });
    }

    const maintenant = new Date().toISOString();
    executer(
      `UPDATE credits SET montant_paye = montant, solde = 0, statut = 'solde',
         synchronise = 0, date_modification = ? WHERE vente_id = ?`,
      [maintenant, venteId],
    );
    executer(
      "UPDATE ventes SET statut = 'annulee', synchronise = 0, date_modification = ? WHERE id = ?",
      [maintenant, venteId],
    );
  });

  sauvegarder();
}
