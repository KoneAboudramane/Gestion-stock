import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import initSqlJs, { type Database } from "sql.js";

import { installerSuiviReseau } from "./reseau";
import { SCHEMA_SQL } from "./schema";

let db: Database | null = null;
let cheminFichier: string;

export async function ouvrirBaseDeDonnees(): Promise<Database> {
  if (db) return db;

  const SQL = await initSqlJs({
    // sql.js n'expose pas "./package.json" dans son champ "exports" (Node le
    // refuserait) ; "./dist/*" y est en revanche explicitement autorisé.
    locateFile: (fichier) => require.resolve(`sql.js/dist/${fichier}`),
  });

  const dossierUserData = app.getPath("userData");
  if (!fs.existsSync(dossierUserData)) fs.mkdirSync(dossierUserData, { recursive: true });
  cheminFichier = path.join(dossierUserData, "gestion_stock.sqlite");

  const donneesExistantes = fs.existsSync(cheminFichier) ? fs.readFileSync(cheminFichier) : undefined;
  db = new SQL.Database(donneesExistantes);

  db.run(SCHEMA_SQL);
  migrerColonnesManquantes(db);
  installerSuiviReseau(db);

  return db;
}

/**
 * `CREATE TABLE IF NOT EXISTS` n'ajoute aucune colonne à une table déjà créée
 * sur un poste existant : on complète ici les colonnes ajoutées après coup au
 * schéma, sans jamais toucher aux données déjà présentes.
 */
function migrerColonnesManquantes(base: Database): void {
  const colonnesAAjouter: { table: string; colonne: string; definition: string }[] = [
    { table: "inventaires", colonne: "date_validation", definition: "TEXT" },
    { table: "ventes", colonne: "commande_client_id", definition: "TEXT" },
    { table: "lignes_inventaire", colonne: "prix_achat_fige", definition: "REAL DEFAULT 0" },
    { table: "boutiques", colonne: "date_expiration_abonnement", definition: "TEXT" },
    { table: "boutiques", colonne: "formule", definition: "TEXT DEFAULT 'essentiel'" },
    { table: "boutiques", colonne: "synchro_autorisee", definition: "INTEGER DEFAULT 0" },
    { table: "boutiques", colonne: "reseau_autorise", definition: "INTEGER DEFAULT 0" },
    { table: "boutiques", colonne: "appli_mobile_autorisee", definition: "INTEGER DEFAULT 0" },
    { table: "boutiques", colonne: "essai_formule", definition: "TEXT DEFAULT ''" },
    { table: "boutiques", colonne: "essai_fin", definition: "TEXT" },
    { table: "boutiques", colonne: "option_en_ligne_fin", definition: "TEXT" },
    { table: "boutiques", colonne: "option_en_ligne_suit", definition: "INTEGER DEFAULT 0" },
    { table: "boutiques", colonne: "option_en_ligne_offerte", definition: "INTEGER DEFAULT 0" },
    { table: "boutiques", colonne: "option_reseau_fin", definition: "TEXT" },
    { table: "boutiques", colonne: "option_reseau_suit", definition: "INTEGER DEFAULT 0" },
    { table: "boutiques", colonne: "option_mobile_fin", definition: "TEXT" },
    { table: "boutiques", colonne: "option_mobile_suit", definition: "INTEGER DEFAULT 0" },
    { table: "notifications", colonne: "depot_id", definition: "TEXT" },
    { table: "notifications", colonne: "utilisateur_id", definition: "TEXT" },
    { table: "paiements", colonne: "operateur", definition: "TEXT DEFAULT ''" },
    { table: "clients", colonne: "est_permanent", definition: "INTEGER DEFAULT 1" },
    { table: "paiements_credit", colonne: "utilisateur_id", definition: "TEXT" },
    { table: "lignes_achat", colonne: "quantite_recue", definition: "REAL DEFAULT 0" },
    { table: "receptions", colonne: "valeur_recue", definition: "REAL DEFAULT 0" },
    { table: "receptions", colonne: "montant_paye", definition: "REAL DEFAULT 0" },
    { table: "lignes_vente", colonne: "prix_normal", definition: "REAL" },
    { table: "lignes_vente", colonne: "destockage_id", definition: "TEXT" },
    { table: "destockages", colonne: "operation_id", definition: "TEXT" },
    { table: "pertes_stock", colonne: "annulee", definition: "INTEGER DEFAULT 0" },
    { table: "variantes", colonne: "variante_detail_id", definition: "TEXT" },
    { table: "variantes", colonne: "quantite_detail", definition: "REAL" },
    { table: "variantes", colonne: "recette_quantite", definition: "REAL DEFAULT 1" },
    { table: "variantes", colonne: "recette_frais", definition: "REAL DEFAULT 0" },
    { table: "pertes_stock", colonne: "date_annulation", definition: "TEXT" },
    { table: "receptions", colonne: "annulee", definition: "INTEGER DEFAULT 0" },
    { table: "receptions", colonne: "mode_paiement", definition: "TEXT DEFAULT ''" },
    { table: "receptions", colonne: "operateur_paiement", definition: "TEXT DEFAULT ''" },
    { table: "receptions", colonne: "date_annulation", definition: "TEXT" },
    { table: "dettes_fournisseur", colonne: "reception_id", definition: "TEXT" },
    { table: "paiements_dette_fournisseur", colonne: "annulee", definition: "INTEGER DEFAULT 0" },
    { table: "paiements_dette_fournisseur", colonne: "date_annulation", definition: "TEXT" },
    { table: "paiements_dette_fournisseur", colonne: "annule_par_id", definition: "TEXT" },
    { table: "paiements_dette_fournisseur", colonne: "motif_annulation", definition: "TEXT DEFAULT ''" },
    // Moment réel de la vente (vente saisie après une coupure de courant, voir services/ventes.ts).
    { table: "ventes", colonne: "date_vente", definition: "TEXT" },
    { table: "ventes", colonne: "saisie_differee", definition: "INTEGER DEFAULT 0" },
    // Photos d'articles (image compressée en texte, voir services/produits.ts::definirPhoto).
    { table: "produits", colonne: "vignette", definition: "TEXT DEFAULT ''" },
    { table: "produits", colonne: "photo_grande", definition: "TEXT DEFAULT ''" },
    { table: "variantes", colonne: "vignette", definition: "TEXT DEFAULT ''" },
    { table: "variantes", colonne: "photo_grande", definition: "TEXT DEFAULT ''" },
  ];

  for (const { table, colonne, definition } of colonnesAAjouter) {
    const infos = base.exec(`PRAGMA table_info(${table})`);
    const colonnesExistantes = infos[0]?.values.map((ligne) => ligne[1]) ?? [];
    if (!colonnesExistantes.includes(colonne)) {
      base.run(`ALTER TABLE ${table} ADD COLUMN ${colonne} ${definition}`);
    }
  }
  // Ventes enregistrées avant la date réelle (ou reçues d'un serveur pas encore
  // à jour) : elles ont eu lieu à leur date de création.
  base.run("UPDATE ventes SET date_vente = date_creation WHERE date_vente IS NULL");
}

/** Réécrit le fichier .sqlite sur disque — appelé après chaque écriture pour limiter le risque de perte de données. */
export function sauvegarder(): void {
  // Pas de fichier associé quand la base est injectée pour les tests
  // (definirBaseDeDonneesPourLesTests) : rien à écrire, ce n'est pas une erreur.
  if (!db || !cheminFichier) return;
  const donnees = db.export();
  fs.writeFileSync(cheminFichier, Buffer.from(donnees));
}

/** Fichier .sqlite de ce poste (restauration d'une sauvegarde, voir services/sauvegarde.ts). */
export function cheminBaseDeDonnees(): string {
  return cheminFichier;
}

export function obtenirBaseDeDonnees(): Database {
  if (!db) throw new Error("Base de données locale non initialisée : appeler ouvrirBaseDeDonnees() au démarrage.");
  return db;
}

/** Point d'injection utilisé par les tests (Vitest) : évite de dépendre du
 * module "electron" (app.getPath), indisponible hors du runtime Electron. */
export function definirBaseDeDonneesPourLesTests(instance: Database): void {
  db = instance;
}
