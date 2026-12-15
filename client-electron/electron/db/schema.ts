// Schéma SQLite local. Couvre les 23 tables synchronisables du serveur
// (registre.ts) + `stocks` (jamais synchronisé, recalculé localement à partir
// de `mouvements_stock` — même règle que côté Django).
// Colonnes de suivi de synchro (mêmes que ModeleBase côté Django) sur toutes
// les tables synchronisables : date_creation, date_modification, synchronise
// (0/1 : reste à pousser), supprime (0/1 : soft delete), date_synchronisation.
// Les champs ImageField (photo, logo) ne sont pas synchronisés dans ce passage
// (transfert de fichiers hors périmètre) : absents du schéma local, ignorés
// silencieusement s'ils arrivent dans un pull (voir services/sync.ts). Les photos
// d'articles passent par `vignette` / `photo_grande` (texte : image compressée),
// qui voyagent comme les autres colonnes.
const SUIVI_SYNC = `
  date_creation TEXT,
  date_modification TEXT,
  synchronise INTEGER DEFAULT 0,
  supprime INTEGER DEFAULT 0,
  date_synchronisation TEXT
`;

export const SCHEMA_SQL = `
-- date_expiration_abonnement : NULL = illimité/pas encore configuré, jamais
-- bloquant faute de donnée (voir electron/services/abonnement.ts).
CREATE TABLE IF NOT EXISTS boutiques (
  id TEXT PRIMARY KEY,
  nom TEXT NOT NULL,
  adresse TEXT DEFAULT '',
  telephone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  devise TEXT DEFAULT 'FCFA',
  actif INTEGER DEFAULT 1,
  date_expiration_abonnement TEXT,
  formule TEXT DEFAULT 'essentiel',
  synchro_autorisee INTEGER DEFAULT 0,
  reseau_autorise INTEGER DEFAULT 0,
  appli_mobile_autorisee INTEGER DEFAULT 0,
  essai_formule TEXT DEFAULT '',
  essai_fin TEXT,
  option_en_ligne_fin TEXT,
  option_en_ligne_suit INTEGER DEFAULT 0,
  option_en_ligne_offerte INTEGER DEFAULT 0,
  option_reseau_fin TEXT,
  option_reseau_suit INTEGER DEFAULT 0,
  option_mobile_fin TEXT,
  option_mobile_suit INTEGER DEFAULT 0,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  nom TEXT NOT NULL,
  categorie_parent_id TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS unites (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  nom TEXT NOT NULL,
  abreviation TEXT DEFAULT '',
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS produits (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  nom TEXT NOT NULL,
  categorie_id TEXT,
  unite_id TEXT,
  description TEXT DEFAULT '',
  vignette TEXT DEFAULT '',
  photo_grande TEXT DEFAULT '',
  actif INTEGER DEFAULT 1,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS attributs (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  nom TEXT NOT NULL,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS valeurs_attribut (
  id TEXT PRIMARY KEY,
  attribut_id TEXT NOT NULL,
  valeur TEXT NOT NULL,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS variantes (
  id TEXT PRIMARY KEY,
  produit_id TEXT NOT NULL,
  reference TEXT DEFAULT '',
  code_barres TEXT DEFAULT '',
  prix_achat REAL DEFAULT 0,
  prix_vente REAL DEFAULT 0,
  seuil_alerte REAL DEFAULT 0,
  actif INTEGER DEFAULT 1,
  variante_detail_id TEXT,
  quantite_detail REAL,
  recette_quantite REAL DEFAULT 1,
  recette_frais REAL DEFAULT 0,
  vignette TEXT DEFAULT '',
  photo_grande TEXT DEFAULT '',
  ${SUIVI_SYNC}
);

-- lignes_recette : ingrédients de la recette d'un article fabriqué, pour un lot
-- de variantes.recette_quantite (voir services/recettes.ts).
CREATE TABLE IF NOT EXISTS lignes_recette (
  id TEXT PRIMARY KEY,
  variante_id TEXT NOT NULL,
  ingredient_id TEXT NOT NULL,
  quantite REAL NOT NULL,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS variante_valeurs (
  id TEXT PRIMARY KEY,
  variante_id TEXT NOT NULL,
  valeur_attribut_id TEXT NOT NULL,
  ${SUIVI_SYNC},
  UNIQUE (variante_id, valeur_attribut_id)
);

CREATE TABLE IF NOT EXISTS depots (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  nom TEXT NOT NULL,
  adresse TEXT DEFAULT '',
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  nom TEXT NOT NULL,
  telephone TEXT DEFAULT '',
  adresse TEXT DEFAULT '',
  est_permanent INTEGER DEFAULT 1,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS fournisseurs (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  nom TEXT NOT NULL,
  telephone TEXT DEFAULT '',
  adresse TEXT DEFAULT '',
  contact TEXT DEFAULT '',
  ${SUIVI_SYNC}
);

-- stocks : JAMAIS synchronisé directement, recalculé depuis mouvements_stock.
CREATE TABLE IF NOT EXISTS stocks (
  id TEXT PRIMARY KEY,
  variante_id TEXT NOT NULL,
  depot_id TEXT NOT NULL,
  quantite REAL DEFAULT 0,
  UNIQUE (variante_id, depot_id)
);

-- boutique_logo : local uniquement, hors registre de sync (cf. note ImageField
-- ci-dessus). Le logo choisi ne quitte jamais cet appareil.
CREATE TABLE IF NOT EXISTS boutique_logo (
  boutique_id TEXT PRIMARY KEY,
  logo TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS ventes (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  depot_id TEXT NOT NULL,
  client_id TEXT,
  utilisateur_id TEXT,
  numero TEXT DEFAULT '',
  total_brut REAL DEFAULT 0,
  remise REAL DEFAULT 0,
  total_net REAL DEFAULT 0,
  statut TEXT DEFAULT 'payee',
  commande_client_id TEXT,
  date_vente TEXT,
  saisie_differee INTEGER DEFAULT 0,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS lignes_vente (
  id TEXT PRIMARY KEY,
  vente_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantite REAL NOT NULL,
  prix_unitaire REAL NOT NULL,
  cout_unitaire REAL DEFAULT 0,
  remise REAL DEFAULT 0,
  sous_total REAL DEFAULT 0,
  prix_normal REAL,
  destockage_id TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS paiements (
  id TEXT PRIMARY KEY,
  vente_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  operateur TEXT DEFAULT '',
  montant REAL NOT NULL,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS commandes_achat (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  fournisseur_id TEXT NOT NULL,
  utilisateur_id TEXT,
  numero TEXT DEFAULT '',
  statut TEXT DEFAULT 'brouillon',
  total REAL DEFAULT 0,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS lignes_achat (
  id TEXT PRIMARY KEY,
  commande_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantite REAL NOT NULL,
  prix_achat REAL NOT NULL,
  sous_total REAL DEFAULT 0,
  quantite_recue REAL DEFAULT 0,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS receptions (
  id TEXT PRIMARY KEY,
  commande_id TEXT NOT NULL,
  depot_id TEXT NOT NULL,
  utilisateur_id TEXT,
  valeur_recue REAL DEFAULT 0,
  montant_paye REAL DEFAULT 0,
  mode_paiement TEXT DEFAULT '',
  operateur_paiement TEXT DEFAULT '',
  annulee INTEGER DEFAULT 0,
  date_annulation TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS mouvements_stock (
  id TEXT PRIMARY KEY,
  variante_id TEXT NOT NULL,
  depot_id TEXT NOT NULL,
  type TEXT NOT NULL,
  quantite REAL NOT NULL,
  motif TEXT DEFAULT '',
  reference_type TEXT DEFAULT '',
  reference_id TEXT,
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS transferts_stock (
  id TEXT PRIMARY KEY,
  variante_id TEXT NOT NULL,
  depot_source_id TEXT NOT NULL,
  depot_destination_id TEXT NOT NULL,
  quantite REAL NOT NULL,
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

-- pertes_stock : sortie sans vente (périmé, casse, vol, don...), valeur figée
-- au CUMP du moment (voir services/stock.ts::declarerPerte).
CREATE TABLE IF NOT EXISTS pertes_stock (
  id TEXT PRIMARY KEY,
  variante_id TEXT NOT NULL,
  depot_id TEXT NOT NULL,
  quantite REAL NOT NULL,
  motif TEXT NOT NULL,
  detail TEXT DEFAULT '',
  valeur REAL DEFAULT 0,
  utilisateur_id TEXT,
  annulee INTEGER DEFAULT 0,
  date_annulation TEXT,
  ${SUIVI_SYNC}
);

-- detaillages : « détailler » un article de gros (carton → paquets) ou
-- « regrouper » (paquets → carton) dans un dépôt ; le coût suit (voir
-- services/stock.ts::detaillerOuRegrouper).
CREATE TABLE IF NOT EXISTS detaillages (
  id TEXT PRIMARY KEY,
  depot_id TEXT NOT NULL,
  type TEXT NOT NULL,
  variante_source_id TEXT NOT NULL,
  variante_cible_id TEXT NOT NULL,
  quantite_source REAL NOT NULL,
  quantite_cible REAL NOT NULL,
  cout_unitaire_cible REAL DEFAULT 0,
  utilisateur_id TEXT,
  annulee INTEGER DEFAULT 0,
  date_annulation TEXT,
  ${SUIVI_SYNC}
);

-- destockages : article vendu à prix réduit en caisse jusqu'à date_fin, stock
-- épuisé ou arrêt manuel (voir services/stock.ts::demarrerDestockage).
-- operations_destockage : groupe nommé de déstockages lancés ensemble.
CREATE TABLE IF NOT EXISTS operations_destockage (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  nom TEXT NOT NULL,
  date_fin TEXT,
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS destockages (
  id TEXT PRIMARY KEY,
  variante_id TEXT NOT NULL,
  prix_normal REAL NOT NULL,
  prix_destockage REAL NOT NULL,
  date_fin TEXT,
  statut TEXT DEFAULT 'en_cours',
  motif_fin TEXT DEFAULT '',
  date_arret TEXT,
  utilisateur_id TEXT,
  operation_id TEXT,
  ${SUIVI_SYNC}
);

-- releves_dormants : photo quotidienne des produits dormants (argent qui dort).
CREATE TABLE IF NOT EXISTS releves_dormants (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  date TEXT NOT NULL,
  jours_seuil INTEGER DEFAULT 60,
  nombre_articles INTEGER DEFAULT 0,
  valeur_immobilisee REAL DEFAULT 0,
  ${SUIVI_SYNC}
);

-- evenements_commande : suivi des étapes d'une commande (ajout seul).
CREATE TABLE IF NOT EXISTS evenements_commande (
  id TEXT PRIMARY KEY,
  commande_id TEXT NOT NULL,
  type TEXT NOT NULL,
  utilisateur_id TEXT,
  detail TEXT DEFAULT '',
  montant REAL,
  reference_id TEXT,
  ${SUIVI_SYNC}
);

-- retours_fournisseur : marchandise d'une réception renvoyée au fournisseur.
CREATE TABLE IF NOT EXISTS retours_fournisseur (
  id TEXT PRIMARY KEY,
  commande_id TEXT NOT NULL,
  reception_id TEXT NOT NULL,
  depot_id TEXT NOT NULL,
  motif TEXT DEFAULT '',
  montant REAL DEFAULT 0,
  avoir REAL DEFAULT 0,
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS lignes_retour_fournisseur (
  id TEXT PRIMARY KEY,
  retour_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantite REAL NOT NULL,
  prix_achat REAL DEFAULT 0,
  sous_total REAL DEFAULT 0,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS inventaires (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  depot_id TEXT NOT NULL,
  statut TEXT DEFAULT 'en_cours',
  utilisateur_id TEXT,
  date_validation TEXT,
  ${SUIVI_SYNC}
);

-- prix_achat_fige : CUMP de la variante figé au moment de la validation de cette
-- ligne (voir services/stock.ts::validerInventaire). Ne doit jamais être recalculé
-- après coup : chaque inventaire reste une photo fidèle à sa date, même si le CUMP
-- de la variante continue d'évoluer ensuite au fil des réceptions.
CREATE TABLE IF NOT EXISTS lignes_inventaire (
  id TEXT PRIMARY KEY,
  inventaire_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  qte_theorique REAL DEFAULT 0,
  qte_physique REAL DEFAULT 0,
  ecart REAL DEFAULT 0,
  prix_achat_fige REAL DEFAULT 0,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS credits (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  vente_id TEXT,
  montant REAL NOT NULL,
  montant_paye REAL DEFAULT 0,
  solde REAL DEFAULT 0,
  echeance TEXT,
  statut TEXT DEFAULT 'en_cours',
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS paiements_credit (
  id TEXT PRIMARY KEY,
  credit_id TEXT NOT NULL,
  montant REAL NOT NULL,
  mode TEXT DEFAULT '',
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

-- commandes_client : commande d'un client avant livraison (ventes.CommandeClient).
-- Le stock ne bouge qu'à la livraison (une vente avec commande_client_id) ;
-- le restant à livrer (quantite - quantite_livree) est « réservé » dans le dépôt.
CREATE TABLE IF NOT EXISTS commandes_client (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  depot_id TEXT NOT NULL,
  utilisateur_id TEXT,
  numero TEXT DEFAULT '',
  statut TEXT DEFAULT 'en_attente',
  date_livraison_prevue TEXT,
  note TEXT DEFAULT '',
  total REAL DEFAULT 0,
  avance REAL DEFAULT 0,
  date_annulation TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS lignes_commande_client (
  id TEXT PRIMARY KEY,
  commande_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantite REAL NOT NULL,
  quantite_livree REAL DEFAULT 0,
  prix_unitaire REAL NOT NULL,
  sous_total REAL DEFAULT 0,
  ${SUIVI_SYNC}
);

-- mouvements_compte_client : porte-monnaie du client (argent laissé d'avance).
-- Solde calculé : depot + annulation − utilisation − rendu (voir services/comptesTiers.ts).
CREATE TABLE IF NOT EXISTS mouvements_compte_client (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  type TEXT NOT NULL,
  montant REAL NOT NULL,
  mode TEXT DEFAULT '',
  operateur TEXT DEFAULT '',
  depot_id TEXT,
  vente_id TEXT,
  credit_id TEXT,
  utilisateur_id TEXT,
  motif TEXT DEFAULT '',
  ${SUIVI_SYNC}
);

-- mouvements_compte_fournisseur : avances versées et avoirs de retour.
-- Solde calculé : avance + avoir + annulation − utilisation − remboursement.
CREATE TABLE IF NOT EXISTS mouvements_compte_fournisseur (
  id TEXT PRIMARY KEY,
  fournisseur_id TEXT NOT NULL,
  type TEXT NOT NULL,
  montant REAL NOT NULL,
  mode TEXT DEFAULT '',
  operateur TEXT DEFAULT '',
  depot_id TEXT,
  reception_id TEXT,
  retour_id TEXT,
  dette_id TEXT,
  utilisateur_id TEXT,
  motif TEXT DEFAULT '',
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS dettes_fournisseur (
  id TEXT PRIMARY KEY,
  fournisseur_id TEXT NOT NULL,
  commande_id TEXT,
  montant REAL NOT NULL,
  montant_paye REAL DEFAULT 0,
  solde REAL DEFAULT 0,
  statut TEXT DEFAULT 'en_cours',
  reception_id TEXT,
  ${SUIVI_SYNC}
);

-- echeances_credit : tranches prévues d'un échéancier de crédit client.
CREATE TABLE IF NOT EXISTS echeances_credit (
  id TEXT PRIMARY KEY,
  credit_id TEXT NOT NULL,
  date_echeance TEXT NOT NULL,
  montant REAL NOT NULL,
  ${SUIVI_SYNC}
);

-- echeances_dette : tranches prévues d'un échéancier de remboursement.
CREATE TABLE IF NOT EXISTS echeances_dette (
  id TEXT PRIMARY KEY,
  dette_id TEXT NOT NULL,
  date_echeance TEXT NOT NULL,
  montant REAL NOT NULL,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS paiements_dette_fournisseur (
  id TEXT PRIMARY KEY,
  dette_id TEXT NOT NULL,
  montant REAL NOT NULL,
  mode TEXT DEFAULT '',
  annulee INTEGER DEFAULT 0,
  date_annulation TEXT,
  annule_par_id TEXT,
  motif_annulation TEXT DEFAULT '',
  ${SUIVI_SYNC}
);

-- Trésorerie (suivi de caisse, séparé de l'écran de vente "Caisse") --
-- Le solde d'un dépôt n'est jamais stocké : agrégat à la volée sur
-- mouvements_caisse (voir services/tresorerie.ts::soldeCaisse), même règle
-- que "stocks" côté stock mais sans table dérivée à tenir à jour ici.

CREATE TABLE IF NOT EXISTS depenses (
  id TEXT PRIMARY KEY,
  depot_id TEXT NOT NULL,
  categorie TEXT NOT NULL,
  montant REAL NOT NULL,
  description TEXT DEFAULT '',
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS transferts_caisse (
  id TEXT PRIMARY KEY,
  depot_id TEXT NOT NULL,
  utilisateur_source_id TEXT,
  operateur TEXT NOT NULL,
  montant REAL NOT NULL,
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS clotures_caisse (
  id TEXT PRIMARY KEY,
  depot_id TEXT NOT NULL,
  solde_theorique REAL NOT NULL,
  solde_compte REAL NOT NULL,
  ecart REAL DEFAULT 0,
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

-- reference_id : UUID libre (pas une FK, comme mouvements_stock.reference_id) —
-- absent de champsFK dans registre.ts.
CREATE TABLE IF NOT EXISTS mouvements_caisse (
  id TEXT PRIMARY KEY,
  depot_id TEXT NOT NULL,
  type TEXT NOT NULL,
  categorie TEXT NOT NULL,
  montant REAL NOT NULL,
  motif TEXT DEFAULT '',
  reference_type TEXT DEFAULT '',
  reference_id TEXT,
  utilisateur_id TEXT,
  ${SUIVI_SYNC}
);

CREATE TABLE IF NOT EXISTS parametres (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  cle TEXT NOT NULL,
  valeur TEXT DEFAULT '',
  ${SUIVI_SYNC}
);

-- Phase 2 (squelette, adaptateurs simulés) --

CREATE TABLE IF NOT EXISTS transactions_mobile_money (
  id TEXT PRIMARY KEY,
  paiement_id TEXT NOT NULL,
  fournisseur TEXT NOT NULL,
  numero_telephone TEXT DEFAULT '',
  reference_externe TEXT DEFAULT '',
  statut TEXT DEFAULT 'en_attente',
  montant REAL DEFAULT 0,
  donnees_brutes TEXT DEFAULT '{}',
  ${SUIVI_SYNC}
);

-- Notification : alerte interne du système (ex. rupture de stock) — pas de
-- canal/destinataire/envoi, juste un message à lire, rattaché à un dépôt.
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  depot_id TEXT,
  type TEXT NOT NULL DEFAULT 'alerte_rupture',
  message TEXT DEFAULT '',
  reference_type TEXT DEFAULT '',
  reference_id TEXT,
  lu INTEGER NOT NULL DEFAULT 0,
  ${SUIVI_SYNC}
);

-- Message : communication sortante vers un client (WhatsApp/SMS) — rappel de
-- crédit, ticket de vente. Contrairement à Notification, a un vrai
-- destinataire/canal/statut d'envoi.
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  boutique_id TEXT NOT NULL,
  depot_id TEXT,
  utilisateur_id TEXT,
  type TEXT NOT NULL,
  canal TEXT DEFAULT 'interne',
  destinataire TEXT DEFAULT '',
  message TEXT DEFAULT '',
  reference_type TEXT DEFAULT '',
  reference_id TEXT,
  statut TEXT DEFAULT 'en_attente',
  date_envoi TEXT,
  ${SUIVI_SYNC}
);

-- Réinitialisation de la boutique (docs/plan_reinitialisation_boutique.md) :
-- génération des données de ce poste et réinitialisation faite hors ligne,
-- pas encore transmise au serveur. Hors registre de synchro. Dans la base (et
-- donc dans les sauvegardes) pour que génération et données restent ensemble.
CREATE TABLE IF NOT EXISTS reinitialisation_boutique (
  boutique_id TEXT PRIMARY KEY,
  generation INTEGER NOT NULL DEFAULT 0,
  attente_generation INTEGER,
  attente_niveau TEXT,
  attente_date TEXT,
  attente_depot TEXT
);
`;
