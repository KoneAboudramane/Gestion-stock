import fs from "node:fs";

import { dansUneTransaction, executer, unResultat } from "../db/helpers";
import { cheminBaseDeDonnees, obtenirBaseDeDonnees, sauvegarder } from "../db/index";
import { REGISTRE_CLIENT } from "../db/registre";
import { desactiverComptesNonPatron } from "./auth";
import { sauvegarderMaintenant } from "./sauvegarde";

/**
 * Réinitialisation de la boutique sur ce poste (docs/plan_reinitialisation_boutique.md),
 * miroir de synchronisation/reinitialisation.py.
 *
 * Le Patron réinitialise ici, même hors ligne : copie de secours, effacement,
 * génération + 1, et la réinitialisation reste « à transmettre » au serveur
 * (voir sync.ts::synchroniser). Un poste dont le serveur a changé de génération
 * (réinitialisé ailleurs) le « suit » : copie de secours, effacement complet,
 * puis rechargement de tout depuis le serveur.
 */

export type NiveauReinitialisation = "activite" | "tout";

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
const PARAMETRES_CONSERVES = ["code_activation"];

export interface AttenteReinitialisation {
  generation: number;
  niveau: NiveauReinitialisation;
  date: string;
  depotConserve: string | null;
}

export interface EtatReinitialisation {
  generation: number;
  attente: AttenteReinitialisation | null;
}

interface LigneEtat {
  generation: number;
  attente_generation: number | null;
  attente_niveau: string | null;
  attente_date: string | null;
  attente_depot: string | null;
}

export function etatReinitialisation(boutiqueId: string): EtatReinitialisation {
  const ligne = unResultat<LigneEtat>("SELECT * FROM reinitialisation_boutique WHERE boutique_id = ?", [boutiqueId]);
  if (!ligne) return { generation: 0, attente: null };
  return {
    generation: Number(ligne.generation ?? 0),
    attente:
      ligne.attente_generation != null && ligne.attente_niveau
        ? {
            generation: Number(ligne.attente_generation),
            niveau: ligne.attente_niveau as NiveauReinitialisation,
            date: String(ligne.attente_date ?? ""),
            depotConserve: ligne.attente_depot ?? null,
          }
        : null,
  };
}

function ecrireEtat(boutiqueId: string, etat: EtatReinitialisation): void {
  executer(
    `INSERT OR REPLACE INTO reinitialisation_boutique
       (boutique_id, generation, attente_generation, attente_niveau, attente_date, attente_depot)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      boutiqueId,
      etat.generation,
      etat.attente?.generation ?? null,
      etat.attente?.niveau ?? null,
      etat.attente?.date ?? null,
      etat.attente?.depotConserve ?? null,
    ],
  );
}

export function generationLocale(boutiqueId: string): number {
  return etatReinitialisation(boutiqueId).generation;
}

/**
 * Copie de la base avant d'effacer, à côté d'elle (« … .avant-reinitialisation-<date> »,
 * comme la restauration), plus une sauvegarde chiffrée si la sauvegarde est paramétrée.
 * Renvoie le chemin de la copie (null quand la base n'a pas de fichier : tests).
 */
export function copieAvantReinitialisation(maintenant = new Date()): string | null {
  try {
    sauvegarderMaintenant(maintenant);
  } catch {
    // Sauvegarde non paramétrée ou dossier absent : la copie locale suffit.
  }
  const cheminBase = cheminBaseDeDonnees();
  if (!cheminBase) return null;
  const chemin = `${cheminBase}.avant-reinitialisation-${maintenant.toISOString().replace(/[:.]/g, "-")}`;
  fs.writeFileSync(chemin, Buffer.from(obtenirBaseDeDonnees().export()));
  return chemin;
}

/** Le dépôt gardé par « Tout effacer » : le plus ancien encore actif. */
export function depotAGarder(boutiqueId: string): string | null {
  const depot =
    unResultat<{ id: string }>(
      "SELECT id FROM depots WHERE boutique_id = ? AND COALESCE(supprime, 0) = 0 ORDER BY date_creation LIMIT 1",
      [boutiqueId],
    ) ?? unResultat<{ id: string }>("SELECT id FROM depots WHERE boutique_id = ? ORDER BY date_creation LIMIT 1", [boutiqueId]);
  return depot?.id ?? null;
}

/**
 * Efface les données de la boutique sur ce poste. `tout` : niveau « Tout effacer »
 * (`depotGarde` reste). `complet` : tout ce qui se synchronise, dépôts compris —
 * pour un poste qui suit une réinitialisation et va tout recharger du serveur.
 */
export function effacerDonneesLocales(
  boutiqueId: string,
  mode: NiveauReinitialisation | "complet",
  depotGarde: string | null = null,
): void {
  const toutEffacer = mode !== "activite";
  dansUneTransaction(() => {
    // Stock calculé (hors registre), avant ses dépôts.
    executer("DELETE FROM stocks WHERE depot_id IN (SELECT id FROM depots WHERE boutique_id = ?)", [boutiqueId]);
    for (const entree of [...REGISTRE_CLIENT].reverse()) {
      if (entree.table === "comptes.Boutique") continue;
      if (!toutEffacer && TABLES_REFERENTIEL.has(entree.table)) continue;
      let sql = `DELETE FROM ${entree.tableLocale} WHERE (${entree.clauseBoutique})`;
      const parametres: string[] = [boutiqueId];
      if (entree.table === "stock.Depot" && mode === "tout" && depotGarde) {
        sql += " AND id <> ?";
        parametres.push(depotGarde);
      }
      if (entree.table === "configuration.Parametre" && mode !== "complet") {
        sql += ` AND cle NOT IN (${PARAMETRES_CONSERVES.map(() => "?").join(", ")})`;
        parametres.push(...PARAMETRES_CONSERVES);
      }
      executer(sql, parametres);
    }
  });
}

export class ReinitialisationInterditeError extends Error {}

/**
 * Réinitialisation demandée par le Patron sur ce poste (mot de passe déjà vérifié).
 * Fonctionne hors ligne : la réinitialisation reste à transmettre au serveur.
 */
export function reinitialiserLocalement(params: {
  boutiqueId: string;
  role: string;
  niveau: NiveauReinitialisation;
  estCaisse: boolean;
  maintenant?: Date;
}): EtatReinitialisation & { copie: string | null } {
  if (params.role !== "Patron") throw new ReinitialisationInterditeError("Seul le Patron peut réinitialiser la boutique.");
  if (params.estCaisse) {
    throw new ReinitialisationInterditeError(
      "Cette caisse est branchée au poste principal : réinitialisez la boutique depuis le poste principal.",
    );
  }
  if (params.niveau !== "activite" && params.niveau !== "tout") {
    throw new ReinitialisationInterditeError("Niveau de réinitialisation inconnu.");
  }
  const maintenant = params.maintenant ?? new Date();
  const copie = copieAvantReinitialisation(maintenant);
  const actuel = etatReinitialisation(params.boutiqueId);
  const depotGarde = params.niveau === "tout" ? depotAGarder(params.boutiqueId) : null;

  effacerDonneesLocales(params.boutiqueId, params.niveau, depotGarde);
  if (params.niveau === "tout") desactiverComptesNonPatron(params.boutiqueId);

  // Deux réinitialisations hors ligne de suite : le serveur n'en reçoit qu'une,
  // au niveau le plus fort des deux.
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
  ecrireEtat(params.boutiqueId, etat);
  sauvegarder();
  return { ...etat, copie };
}

/** Le serveur a accepté la réinitialisation transmise : plus rien en attente. */
export function marquerReinitialisationTransmise(boutiqueId: string): void {
  const etat = etatReinitialisation(boutiqueId);
  ecrireEtat(boutiqueId, { generation: etat.generation, attente: null });
  sauvegarder();
}

/**
 * La boutique a été réinitialisée ailleurs (le serveur a une autre génération) :
 * copie de secours, effacement de tout ce qui se synchronise, nouvelle génération.
 * L'appelant recharge ensuite tout depuis le serveur.
 */
export function suivreReinitialisation(boutiqueId: string, generationServeur: number): string | null {
  const copie = copieAvantReinitialisation();
  effacerDonneesLocales(boutiqueId, "complet");
  ecrireEtat(boutiqueId, { generation: generationServeur, attente: null });
  sauvegarder();
  return copie;
}

