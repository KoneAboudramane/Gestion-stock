import { randomUUID } from "node:crypto";
import type { SqlValue } from "sql.js";

import { dansUneTransaction, executer, tousLesResultats, unResultat } from "../db/helpers";
import { sauvegarder } from "../db/index";

/**
 * Miroir de catalogue/services.py (Django, Étape 2) : un produit simple a
 * toujours au moins une variante par défaut (CLAUDE.md règle 5). Écrit contre
 * la base locale (architecture « local d'abord ») ; la synchro (Étape 10)
 * pousse ensuite ces lignes au serveur, sans code supplémentaire ici.
 */

export class ErreurProduit extends Error {}

function versEntier(valeur: boolean | number | undefined, defaut: number): number {
  if (valeur === undefined) return defaut;
  return typeof valeur === "boolean" ? (valeur ? 1 : 0) : valeur;
}

// --- Référence automatique ---
// Générée seulement si le champ est laissé vide par l'utilisateur (voir
// FormulaireProduit) : REF-000001, REF-000002, ... par boutique, comptée sur
// toutes les variantes déjà créées (y compris supprimées) pour rester unique —
// et au-delà du plus grand numéro déjà porté (références attribuées après coup
// aux anciens articles, voir attribuerReferencesManquantes).
function genererReferenceProduit(boutiqueId: string): string {
  const resultat = unResultat<{ n: number }>(
    "SELECT COUNT(*) as n FROM variantes v JOIN produits p ON p.id = v.produit_id WHERE p.boutique_id = ?",
    [boutiqueId],
  );
  const compteur = Math.max(resultat ? Number(resultat.n) : 0, plusGrandNumeroReference(boutiqueId)) + 1;
  return `REF-${String(compteur).padStart(6, "0")}`;
}

/** Plus grand numéro REF-xxxxxx déjà utilisé dans la boutique (0 si aucun). */
function plusGrandNumeroReference(boutiqueId: string): number {
  return tousLesResultats<{ reference: string }>(
    `SELECT v.reference as reference FROM variantes v JOIN produits p ON p.id = v.produit_id
     WHERE p.boutique_id = ? AND v.reference LIKE 'REF-%'`,
    [boutiqueId],
  ).reduce((max, r) => {
    const n = Number(r.reference.slice(4));
    return Number.isInteger(n) && n > max ? n : max;
  }, 0);
}

/**
 * Appelé à l'ouverture de l'appli (Shell.tsx) : donne une référence aux articles
 * qui n'en ont pas (créés avant la référence automatique), à la suite de la
 * numérotation, dans l'ordre de création. Remonte au serveur par la synchro.
 */
export function attribuerReferencesManquantes(boutiqueId: string): number {
  const sansReference = tousLesResultats<{ id: string }>(
    `SELECT v.id as id FROM variantes v JOIN produits p ON p.id = v.produit_id
     WHERE p.boutique_id = ? AND p.supprime = 0 AND v.supprime = 0 AND TRIM(COALESCE(v.reference, '')) = ''
     ORDER BY v.date_creation`,
    [boutiqueId],
  );
  if (sansReference.length === 0) return 0;
  dansUneTransaction(() => {
    const maintenant = new Date().toISOString();
    for (const v of sansReference) {
      executer("UPDATE variantes SET reference = ?, synchronise = 0, date_modification = ? WHERE id = ?", [
        genererReferenceProduit(boutiqueId),
        maintenant,
        v.id,
      ]);
    }
  });
  sauvegarder();
  return sansReference.length;
}

// Exposée pour l'aperçu côté UI (tableau "Plusieurs produits") : donne la
// référence qui sera assignée au prochain produit créé, sans rien écrire en
// base. Reste correcte tant qu'aucune autre création ne s'intercale (usage
// mono-utilisateur, session d'ajout groupé courte).
export function prochaineReferenceProduit(boutiqueId: string): string {
  return genererReferenceProduit(boutiqueId);
}

function boutiqueIdDuProduit(produitId: string): string {
  const resultat = unResultat<{ boutiqueId: string }>("SELECT boutique_id as boutiqueId FROM produits WHERE id = ?", [
    produitId,
  ]);
  if (!resultat) throw new ErreurProduit("Produit introuvable.");
  return resultat.boutiqueId;
}

// --- Produits ---

/** Nom d'article comparable : sans accents, sans majuscules, espaces réduits. */
function cleNomArticle(nom: string): string {
  return cleNomCategorie(nom).replace(/\s+/g, " ");
}

/** Refuse un nom d'article déjà pris dans la boutique (articles non supprimés). */
function verifierNomArticleLibre(boutiqueId: string, nom: string, saufProduitId?: string): void {
  const cle = cleNomArticle(nom);
  const doublon = tousLesResultats<{ id: string; nom: string }>(
    "SELECT id, nom FROM produits WHERE boutique_id = ? AND supprime = 0",
    [boutiqueId],
  ).find((p) => p.id !== saufProduitId && cleNomArticle(p.nom) === cle);
  if (doublon) throw new ErreurProduit(`Un article nommé « ${doublon.nom} » existe déjà.`);
}

/** Refuse un code-barres déjà porté par un autre article de la boutique (vide = pas de contrôle). */
function verifierCodeBarresLibre(boutiqueId: string, codeBarres: string, saufVarianteId?: string): void {
  const code = codeBarres.trim();
  if (!code) return;
  const doublon = unResultat<{ nom: string }>(
    `SELECT p.nom as nom FROM variantes v JOIN produits p ON p.id = v.produit_id
     WHERE p.boutique_id = ? AND p.supprime = 0 AND v.supprime = 0 AND TRIM(v.code_barres) = ? AND v.id <> ?`,
    [boutiqueId, code, saufVarianteId ?? ""],
  );
  if (doublon) throw new ErreurProduit(`Le code-barres ${code} est déjà utilisé par « ${doublon.nom} ».`);
}

export interface ProduitResume {
  id: string;
  nom: string;
  reference: string | null;
  categorieNom: string | null;
  actif: number;
  prixVente: number | null;
  prixAchat: number | null;
  dateCreation: string;
  enStock: number;
  /** Toutes variantes et tous dépôts confondus. */
  quantiteStock: number;
  /** Seuil d'alerte de la variante par défaut. */
  seuilAlerte: number;
  /** Stock valorisé au prix d'achat de chaque variante. */
  valeurStock: number;
  /** Dépôts où l'article a une ligne de stock (même à 0) : quantité et valeur dans ce dépôt. */
  stocksParDepot: Record<string, { quantite: number; valeur: number }>;
  /**
   * Vente au détail : « gros » = se déballe en `quantite` unités de l'article `autreNom` ;
   * « detail » = article vendu à l'unité, détail de l'article `autreNom`. null = ni l'un ni l'autre.
   */
  venteDetail: { role: "gros" | "detail"; autreNom: string; quantite: number } | null;
  /** Vignette de l'article, sinon celle de sa première variante qui en a une ; '' = pas de photo. */
  vignette: string;
}

export function listerProduits(boutiqueId: string, terme = ""): ProduitResume[] {
  const motif = `%${terme}%`;
  const stocksParDepot = new Map<string, Record<string, { quantite: number; valeur: number }>>();
  for (const s of tousLesResultats<{ produitId: string; depotId: string; quantite: number; valeur: number }>(
    `SELECT v.produit_id as produitId, s.depot_id as depotId,
            SUM(s.quantite) as quantite, SUM(s.quantite * v.prix_achat) as valeur
     FROM stocks s
     JOIN variantes v ON v.id = s.variante_id
     JOIN produits p ON p.id = v.produit_id
     JOIN depots d ON d.id = s.depot_id
     WHERE p.boutique_id = ? AND p.supprime = 0 AND v.supprime = 0 AND d.supprime = 0
     GROUP BY v.produit_id, s.depot_id`,
    [boutiqueId],
  )) {
    const parDepot = stocksParDepot.get(s.produitId) ?? {};
    parDepot[s.depotId] = { quantite: Number(s.quantite), valeur: Number(s.valeur) };
    stocksParDepot.set(s.produitId, parDepot);
  }
  // Liens de vente au détail : le carton (gros) et l'article vendu à l'unité (détail), dans les deux sens.
  const venteDetail = new Map<string, NonNullable<ProduitResume["venteDetail"]>>();
  for (const l of tousLesResultats<{ grosId: string; grosNom: string; detailId: string; detailNom: string; quantite: number }>(
    `SELECT pg.id as grosId, pg.nom as grosNom, pd.id as detailId, pd.nom as detailNom, v.quantite_detail as quantite
     FROM variantes v
     JOIN produits pg ON pg.id = v.produit_id
     JOIN variantes d ON d.id = v.variante_detail_id
     JOIN produits pd ON pd.id = d.produit_id
     WHERE pg.boutique_id = ? AND v.supprime = 0 AND d.supprime = 0 AND pg.supprime = 0 AND pd.supprime = 0`,
    [boutiqueId],
  )) {
    venteDetail.set(l.grosId, { role: "gros", autreNom: l.detailNom, quantite: Number(l.quantite) });
    if (!venteDetail.has(l.detailId)) venteDetail.set(l.detailId, { role: "detail", autreNom: l.grosNom, quantite: Number(l.quantite) });
  }
  return tousLesResultats<Omit<ProduitResume, "stocksParDepot" | "venteDetail">>(
    `SELECT p.id as id, p.nom as nom, v.reference as reference, c.nom as categorieNom, p.actif as actif,
            v.prix_vente as prixVente, v.prix_achat as prixAchat, p.date_creation as dateCreation,
            COALESCE(NULLIF(p.vignette, ''), (SELECT v3.vignette FROM variantes v3
              WHERE v3.produit_id = p.id AND v3.supprime = 0 AND v3.vignette != '' LIMIT 1), '') as vignette,
            CASE WHEN EXISTS (
              SELECT 1 FROM stocks s
              JOIN variantes v2 ON v2.id = s.variante_id
              WHERE v2.produit_id = p.id AND v2.supprime = 0 AND s.quantite > 0
            ) THEN 1 ELSE 0 END as enStock,
            COALESCE(v.seuil_alerte, 0) as seuilAlerte,
            COALESCE((SELECT SUM(s.quantite) FROM stocks s JOIN variantes v2 ON v2.id = s.variante_id
              WHERE v2.produit_id = p.id AND v2.supprime = 0), 0) as quantiteStock,
            COALESCE((SELECT SUM(s.quantite * v2.prix_achat) FROM stocks s JOIN variantes v2 ON v2.id = s.variante_id
              WHERE v2.produit_id = p.id AND v2.supprime = 0), 0) as valeurStock
     FROM produits p
     LEFT JOIN categories c ON c.id = p.categorie_id
     LEFT JOIN variantes v ON v.produit_id = p.id AND v.supprime = 0
     WHERE p.boutique_id = ? AND p.supprime = 0 AND p.nom LIKE ?
     GROUP BY p.id
     ORDER BY p.nom`,
    [boutiqueId, motif],
  ).map((p) => ({
    ...p,
    quantiteStock: Number(p.quantiteStock),
    seuilAlerte: Number(p.seuilAlerte),
    valeurStock: Number(p.valeurStock),
    stocksParDepot: stocksParDepot.get(p.id) ?? {},
    venteDetail: venteDetail.get(p.id) ?? null,
  }));
}

export interface VarianteDetail {
  id: string;
  reference: string;
  codeBarres: string;
  prixAchat: number;
  prixVente: number;
  seuilAlerte: number;
  actif: number;
  quantiteStock: number;
  valeurs: string[];
  /** Photo propre à la variante ('' = celle de l'article s'affiche). */
  vignette: string;
  photoGrande: string;
}

export interface ProduitDetail {
  id: string;
  nom: string;
  categorieId: string | null;
  categorieNom: string | null;
  uniteId: string | null;
  uniteNom: string | null;
  description: string;
  actif: number;
  vignette: string;
  photoGrande: string;
  variantes: VarianteDetail[];
}

export function obtenirProduit(id: string): ProduitDetail | undefined {
  const produit = unResultat<Omit<ProduitDetail, "variantes">>(
    `SELECT p.id as id, p.nom as nom, p.categorie_id as categorieId, c.nom as categorieNom,
            p.unite_id as uniteId, u.nom as uniteNom, p.description as description, p.actif as actif,
            COALESCE(p.vignette, '') as vignette, COALESCE(p.photo_grande, '') as photoGrande
     FROM produits p
     LEFT JOIN categories c ON c.id = p.categorie_id
     LEFT JOIN unites u ON u.id = p.unite_id
     WHERE p.id = ? AND p.supprime = 0`,
    [id],
  );
  if (!produit) return undefined;

  const variantesBrutes = tousLesResultats<Omit<VarianteDetail, "valeurs">>(
    `SELECT id, reference, code_barres as codeBarres, prix_achat as prixAchat, prix_vente as prixVente,
            seuil_alerte as seuilAlerte, actif,
            COALESCE(vignette, '') as vignette, COALESCE(photo_grande, '') as photoGrande,
            (SELECT COALESCE(SUM(quantite), 0) FROM stocks WHERE variante_id = variantes.id) as quantiteStock
     FROM variantes WHERE produit_id = ? AND supprime = 0 ORDER BY date_creation`,
    [id],
  );

  const variantes = variantesBrutes.map((v) => ({
    ...v,
    valeurs: tousLesResultats<{ libelle: string }>(
      `SELECT a.nom || ': ' || va.valeur as libelle
       FROM variante_valeurs vv
       JOIN valeurs_attribut va ON va.id = vv.valeur_attribut_id
       JOIN attributs a ON a.id = va.attribut_id
       WHERE vv.variante_id = ? AND vv.supprime = 0`,
      [v.id],
    ).map((r) => r.libelle),
  }));

  return { ...produit, variantes };
}

export interface ParametresProduit {
  boutiqueId: string;
  nom: string;
  categorieId?: string | null;
  uniteId?: string | null;
  description?: string;
  reference?: string;
  codeBarres?: string;
  prixAchat?: number;
  prixVente?: number;
  seuilAlerte?: number;
}

export function creerProduit(params: ParametresProduit): { produitId: string; varianteId: string } {
  const {
    boutiqueId,
    nom,
    categorieId = null,
    uniteId = null,
    description = "",
    reference = "",
    codeBarres = "",
    prixAchat = 0,
    prixVente = 0,
    seuilAlerte = 0,
  } = params;

  if (!nom.trim()) throw new ErreurProduit("Le nom du produit est requis.");
  verifierNomArticleLibre(boutiqueId, nom);
  verifierCodeBarresLibre(boutiqueId, codeBarres);

  const resultat = dansUneTransaction(() => {
    const maintenant = new Date().toISOString();
    const produitId = randomUUID();
    executer(
      `INSERT INTO produits (id, boutique_id, nom, categorie_id, unite_id, description, actif, date_creation, date_modification)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [produitId, boutiqueId, nom, categorieId, uniteId, description, maintenant, maintenant],
    );

    const varianteId = randomUUID();
    const referenceFinale = reference.trim() || genererReferenceProduit(boutiqueId);
    executer(
      `INSERT INTO variantes
         (id, produit_id, reference, code_barres, prix_achat, prix_vente, seuil_alerte, actif, date_creation, date_modification)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [varianteId, produitId, referenceFinale, codeBarres, prixAchat, prixVente, seuilAlerte, maintenant, maintenant],
    );

    return { produitId, varianteId };
  });

  sauvegarder();
  return resultat;
}

export function modifierProduit(
  id: string,
  champs: Partial<{
    nom: string;
    categorieId: string | null;
    uniteId: string | null;
    description: string;
    actif: boolean;
  }>,
): void {
  const mapping: Record<string, string> = {
    nom: "nom",
    categorieId: "categorie_id",
    uniteId: "unite_id",
    description: "description",
    actif: "actif",
  };
  if (champs.nom !== undefined) {
    // Contrôle seulement si le nom change : un doublon ancien ne bloque pas les autres modifications.
    const actuel = unResultat<{ nom: string }>("SELECT nom FROM produits WHERE id = ?", [id]);
    if (!actuel || cleNomArticle(actuel.nom) !== cleNomArticle(champs.nom)) {
      verifierNomArticleLibre(boutiqueIdDuProduit(id), champs.nom, id);
    }
  }
  const colonnes: string[] = [];
  const valeurs: SqlValue[] = [];
  for (const [cle, valeur] of Object.entries(champs)) {
    if (valeur === undefined) continue;
    colonnes.push(`${mapping[cle]} = ?`);
    valeurs.push(typeof valeur === "boolean" ? (valeur ? 1 : 0) : valeur);
  }
  if (colonnes.length === 0) return;

  const maintenant = new Date().toISOString();
  colonnes.push("date_modification = ?", "synchronise = 0");
  valeurs.push(maintenant);
  executer(`UPDATE produits SET ${colonnes.join(", ")} WHERE id = ?`, [...valeurs, id]);
  sauvegarder();
}

export function supprimerProduit(id: string): void {
  const maintenant = new Date().toISOString();
  dansUneTransaction(() => {
    executer("UPDATE produits SET supprime = 1, synchronise = 0, date_modification = ? WHERE id = ?", [
      maintenant,
      id,
    ]);
    executer(
      "UPDATE variantes SET supprime = 1, synchronise = 0, date_modification = ? WHERE produit_id = ? AND supprime = 0",
      [maintenant, id],
    );
  });
  sauvegarder();
}

// --- Photos (article, ou variante : vide = celle de l'article) ---
// Image déjà réduite et compressée par l'écran (src/lib/photo.ts) : texte
// `data:image/jpeg;base64,…`, qui voyage comme les autres colonnes (synchro,
// réseau local, sauvegarde). Mêmes limites que le serveur (core/images.py).

export interface PhotoArticle {
  vignette: string;
  photoGrande: string;
}

const LIMITES_PHOTO = { vignette: 30_000, photoGrande: 300_000 };

function verifierPhoto(photo: PhotoArticle): void {
  for (const [champ, valeur] of Object.entries(photo) as [keyof PhotoArticle, string][]) {
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(valeur) || valeur.length > LIMITES_PHOTO[champ]) {
      throw new ErreurProduit("Photo refusée : image trop lourde ou dans un format inattendu.");
    }
  }
}

/** `photo` null : retire la photo. */
function enregistrerPhoto(table: "produits" | "variantes", id: string, photo: PhotoArticle | null): void {
  if (photo) verifierPhoto(photo);
  executer(
    `UPDATE ${table} SET vignette = ?, photo_grande = ?, date_modification = ?, synchronise = 0 WHERE id = ?`,
    [photo?.vignette ?? "", photo?.photoGrande ?? "", new Date().toISOString(), id],
  );
  sauvegarder();
}

export function definirPhotoProduit(id: string, photo: PhotoArticle | null): void {
  enregistrerPhoto("produits", id, photo);
}

export function definirPhotoVariante(id: string, photo: PhotoArticle | null): void {
  enregistrerPhoto("variantes", id, photo);
}

// --- Variantes ---

function remplacerValeursVariante(varianteId: string, valeurAttributIds: string[], maintenant: string): void {
  // Soft delete des anciennes lignes : un DELETE SQL les ferait disparaître
  // localement sans jamais informer le serveur si elles étaient déjà
  // synchronisées (même raisonnement que tout le reste du client — Étape 10).
  executer(
    "UPDATE variante_valeurs SET supprime = 1, synchronise = 0, date_modification = ? WHERE variante_id = ? AND supprime = 0",
    [maintenant, varianteId],
  );
  for (const valeurAttributId of valeurAttributIds) {
    executer(
      `INSERT INTO variante_valeurs (id, variante_id, valeur_attribut_id, date_creation, date_modification)
       VALUES (?, ?, ?, ?, ?)`,
      [randomUUID(), varianteId, valeurAttributId, maintenant, maintenant],
    );
  }
}

export interface ParametresVarianteEntree {
  produitId: string;
  reference?: string;
  codeBarres?: string;
  prixAchat?: number;
  prixVente?: number;
  seuilAlerte?: number;
  valeurAttributIds?: string[];
}

export function creerVariante(params: ParametresVarianteEntree): string {
  const {
    produitId,
    reference = "",
    codeBarres = "",
    prixAchat = 0,
    prixVente = 0,
    seuilAlerte = 0,
    valeurAttributIds = [],
  } = params;
  verifierCodeBarresLibre(boutiqueIdDuProduit(produitId), codeBarres);

  const varianteId = dansUneTransaction(() => {
    const maintenant = new Date().toISOString();
    const id = randomUUID();
    const referenceFinale = reference.trim() || genererReferenceProduit(boutiqueIdDuProduit(produitId));
    executer(
      `INSERT INTO variantes
         (id, produit_id, reference, code_barres, prix_achat, prix_vente, seuil_alerte, actif, date_creation, date_modification)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, produitId, referenceFinale, codeBarres, prixAchat, prixVente, seuilAlerte, maintenant, maintenant],
    );
    remplacerValeursVariante(id, valeurAttributIds, maintenant);
    return id;
  });

  sauvegarder();
  return varianteId;
}

export function modifierVariante(
  id: string,
  champs: Partial<{
    reference: string;
    codeBarres: string;
    prixAchat: number;
    prixVente: number;
    seuilAlerte: number;
    actif: boolean;
    valeurAttributIds: string[];
  }>,
): void {
  const { valeurAttributIds, ...reste } = champs;
  if (reste.codeBarres !== undefined) {
    const actuelle = unResultat<{ codeBarres: string; produitId: string }>(
      "SELECT code_barres as codeBarres, produit_id as produitId FROM variantes WHERE id = ?",
      [id],
    );
    if (actuelle && (actuelle.codeBarres ?? "").trim() !== reste.codeBarres.trim()) {
      verifierCodeBarresLibre(boutiqueIdDuProduit(actuelle.produitId), reste.codeBarres, id);
    }
  }
  const mapping: Record<string, string> = {
    reference: "reference",
    codeBarres: "code_barres",
    prixAchat: "prix_achat",
    prixVente: "prix_vente",
    seuilAlerte: "seuil_alerte",
    actif: "actif",
  };
  const colonnes: string[] = [];
  const valeurs: SqlValue[] = [];
  for (const [cle, valeur] of Object.entries(reste)) {
    if (valeur === undefined) continue;
    colonnes.push(`${mapping[cle]} = ?`);
    valeurs.push(versEntier(valeur as boolean | number, 0));
  }

  dansUneTransaction(() => {
    const maintenant = new Date().toISOString();
    if (colonnes.length > 0) {
      colonnes.push("date_modification = ?", "synchronise = 0");
      valeurs.push(maintenant);
      executer(`UPDATE variantes SET ${colonnes.join(", ")} WHERE id = ?`, [...valeurs, id]);
    }
    if (valeurAttributIds !== undefined) {
      remplacerValeursVariante(id, valeurAttributIds, maintenant);
    }
  });

  sauvegarder();
}

// --- Réglages catalogue : catégories, unités, attributs ---

export interface ReferenceNommee {
  id: string;
  nom: string;
}

function creerReferenceNommee(table: string, boutiqueId: string, colonnesSupp: Record<string, SqlValue> = {}): string {
  const id = randomUUID();
  const maintenant = new Date().toISOString();
  const colonnes = ["id", "boutique_id", ...Object.keys(colonnesSupp), "date_creation", "date_modification"];
  const valeurs = [id, boutiqueId, ...Object.values(colonnesSupp), maintenant, maintenant];
  const placeholders = colonnes.map(() => "?").join(", ");
  executer(`INSERT INTO ${table} (${colonnes.join(", ")}) VALUES (${placeholders})`, valeurs);
  sauvegarder();
  return id;
}

function modifierReferenceNommee(table: string, id: string, champs: Record<string, string | undefined>): void {
  const entrees = Object.entries(champs).filter((entree): entree is [string, string] => entree[1] !== undefined);
  const colonnes = entrees.map(([c]) => c);
  if (colonnes.length === 0) return;
  const maintenant = new Date().toISOString();
  const valeurs = entrees.map(([, v]) => v);
  executer(
    `UPDATE ${table} SET ${colonnes.map((c) => `${c} = ?`).join(", ")}, date_modification = ?, synchronise = 0
     WHERE id = ?`,
    [...valeurs, maintenant, id],
  );
  sauvegarder();
}

function supprimerReferenceNommee(table: string, id: string): void {
  const maintenant = new Date().toISOString();
  executer(`UPDATE ${table} SET supprime = 1, synchronise = 0, date_modification = ? WHERE id = ?`, [
    maintenant,
    id,
  ]);
  sauvegarder();
}

export interface CategorieDetail {
  id: string;
  nom: string;
  /** Articles (produits non supprimés) rangés dans cette catégorie. */
  nombreArticles: number;
}

export interface ArticleCategorie {
  varianteId: string;
  produitId: string;
  produitNom: string;
  reference: string;
  prixVente: number;
  /** Stock total, tous dépôts confondus. */
  quantiteStock: number;
  /** Catégorie de l'article (null = sans catégorie). */
  categorieId: string | null;
  prixAchat: number;
  seuilAlerte: number;
}

/** Nom de catégorie comparable : sans accents, sans majuscules, sans espaces autour. */
function cleNomCategorie(nom: string): string {
  return nom
    .trim()
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function listerCategories(boutiqueId: string): ReferenceNommee[] {
  return tousLesResultats<ReferenceNommee>(
    "SELECT id, nom FROM categories WHERE boutique_id = ? AND supprime = 0",
    [boutiqueId],
  ).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export function listerCategoriesDetail(boutiqueId: string): CategorieDetail[] {
  return tousLesResultats<CategorieDetail>(
    `SELECT c.id as id, c.nom as nom,
            (SELECT COUNT(*) FROM produits p WHERE p.categorie_id = c.id AND p.supprime = 0) as nombreArticles
     FROM categories c
     WHERE c.boutique_id = ? AND c.supprime = 0`,
    [boutiqueId],
  )
    .map((c) => ({ ...c, nombreArticles: Number(c.nombreArticles) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

function verifierNomCategorieLibre(boutiqueId: string, nom: string, saufId?: string): void {
  if (!nom.trim()) throw new ErreurProduit("Le nom de la catégorie est requis.");
  const cle = cleNomCategorie(nom);
  if (listerCategories(boutiqueId).some((c) => c.id !== saufId && cleNomCategorie(c.nom) === cle)) {
    throw new ErreurProduit(`La catégorie « ${nom.trim()} » existe déjà.`);
  }
}

export function creerCategorie(boutiqueId: string, nom: string): string {
  verifierNomCategorieLibre(boutiqueId, nom);
  return creerReferenceNommee("categories", boutiqueId, { nom: nom.trim() });
}

export function modifierCategorie(id: string, nom: string): void {
  const categorie = unResultat<{ boutiqueId: string }>("SELECT boutique_id as boutiqueId FROM categories WHERE id = ?", [
    id,
  ]);
  if (!categorie) throw new ErreurProduit("Catégorie introuvable.");
  verifierNomCategorieLibre(categorie.boutiqueId, nom, id);
  modifierReferenceNommee("categories", id, { nom: nom.trim() });
}

/**
 * Supprime une catégorie. Si des articles y sont encore rangés, il faut dire où
 * les déplacer : `remplacementId` (une autre catégorie, ou null = sans catégorie).
 * Sans ce choix, la suppression est refusée — pour ne pas laisser d'articles orphelins.
 */
export function supprimerCategorie(id: string, remplacementId?: string | null): void {
  const { nombre } = unResultat<{ nombre: number }>(
    "SELECT COUNT(*) as nombre FROM produits WHERE categorie_id = ? AND supprime = 0",
    [id],
  )!;
  if (Number(nombre) > 0 && remplacementId === undefined) {
    throw new ErreurProduit(
      `${nombre} article(s) sont encore dans cette catégorie : choisissez où les déplacer avant de la supprimer.`,
    );
  }
  if (remplacementId === id) throw new ErreurProduit("Choisissez une autre catégorie.");
  dansUneTransaction(() => {
    if (Number(nombre) > 0) {
      executer(
        `UPDATE produits SET categorie_id = ?, date_modification = ?, synchronise = 0
         WHERE categorie_id = ? AND supprime = 0`,
        [remplacementId ?? null, new Date().toISOString(), id],
      );
    }
    supprimerReferenceNommee("categories", id);
  });
}

function articlesOu(condition: string, parametre: string): ArticleCategorie[] {
  return tousLesResultats<ArticleCategorie>(
    `SELECT v.id as varianteId, p.id as produitId, p.nom as produitNom, v.reference as reference,
            v.prix_vente as prixVente, v.prix_achat as prixAchat, v.seuil_alerte as seuilAlerte,
            p.categorie_id as categorieId,
            COALESCE((SELECT SUM(s.quantite) FROM stocks s WHERE s.variante_id = v.id), 0) as quantiteStock
     FROM produits p
     JOIN variantes v ON v.produit_id = p.id AND v.supprime = 0
     WHERE ${condition} AND p.supprime = 0`,
    [parametre],
  )
    .map((a) => ({
      ...a,
      categorieId: a.categorieId ?? null,
      prixVente: Number(a.prixVente),
      prixAchat: Number(a.prixAchat ?? 0),
      seuilAlerte: Number(a.seuilAlerte ?? 0),
      quantiteStock: Number(a.quantiteStock),
    }))
    .sort((a, b) => a.produitNom.localeCompare(b.produitNom, "fr") || a.reference.localeCompare(b.reference, "fr"));
}

export function listerArticlesCategorie(categorieId: string): ArticleCategorie[] {
  return articlesOu("p.categorie_id = ?", categorieId);
}

/** Tous les articles de la boutique avec leur catégorie : chiffres par catégorie et « Sans catégorie ». */
export function listerArticlesBoutique(boutiqueId: string): ArticleCategorie[] {
  return articlesOu("p.boutique_id = ?", boutiqueId);
}

export interface UniteResume extends ReferenceNommee {
  abreviation: string;
}

export function listerUnites(boutiqueId: string): UniteResume[] {
  return tousLesResultats<UniteResume>(
    "SELECT id, nom, abreviation FROM unites WHERE boutique_id = ? AND supprime = 0 ORDER BY nom",
    [boutiqueId],
  );
}

export function creerUnite(boutiqueId: string, nom: string, abreviation = ""): string {
  return creerReferenceNommee("unites", boutiqueId, { nom, abreviation });
}

export function modifierUnite(id: string, champs: Partial<{ nom: string; abreviation: string }>): void {
  modifierReferenceNommee("unites", id, champs);
}

export function supprimerUnite(id: string): void {
  supprimerReferenceNommee("unites", id);
}

export function listerAttributs(boutiqueId: string): ReferenceNommee[] {
  return tousLesResultats<ReferenceNommee>(
    "SELECT id, nom FROM attributs WHERE boutique_id = ? AND supprime = 0 ORDER BY nom",
    [boutiqueId],
  );
}

export function creerAttribut(boutiqueId: string, nom: string): string {
  return creerReferenceNommee("attributs", boutiqueId, { nom });
}

export function modifierAttribut(id: string, nom: string): void {
  modifierReferenceNommee("attributs", id, { nom });
}

export function supprimerAttribut(id: string): void {
  supprimerReferenceNommee("attributs", id);
}

export interface ValeurAttributResume {
  id: string;
  valeur: string;
  attributId: string;
}

export function listerValeursAttribut(attributId: string): ValeurAttributResume[] {
  return tousLesResultats<ValeurAttributResume>(
    "SELECT id, valeur, attribut_id as attributId FROM valeurs_attribut WHERE attribut_id = ? AND supprime = 0 ORDER BY valeur",
    [attributId],
  );
}

export function creerValeurAttribut(attributId: string, valeur: string): string {
  const id = randomUUID();
  const maintenant = new Date().toISOString();
  executer(
    "INSERT INTO valeurs_attribut (id, attribut_id, valeur, date_creation, date_modification) VALUES (?, ?, ?, ?, ?)",
    [id, attributId, valeur, maintenant, maintenant],
  );
  sauvegarder();
  return id;
}

export function modifierValeurAttribut(id: string, valeur: string): void {
  if (!valeur.trim()) throw new ErreurProduit("La valeur est requise.");
  const maintenant = new Date().toISOString();
  executer("UPDATE valeurs_attribut SET valeur = ?, synchronise = 0, date_modification = ? WHERE id = ?", [
    valeur.trim(),
    maintenant,
    id,
  ]);
  sauvegarder();
}

/** Une valeur portée par des variantes d'articles ne se supprime pas (elle disparaîtrait des fiches). */
export function supprimerValeurAttribut(id: string): void {
  const usage = unResultat<{ n: number }>(
    `SELECT COUNT(DISTINCT v.produit_id) as n FROM variante_valeurs vv
     JOIN variantes v ON v.id = vv.variante_id AND v.supprime = 0
     JOIN produits p ON p.id = v.produit_id AND p.supprime = 0
     WHERE vv.valeur_attribut_id = ? AND vv.supprime = 0`,
    [id],
  );
  if (usage && Number(usage.n) > 0) {
    throw new ErreurProduit(`Cette valeur est utilisée par ${usage.n} article(s) : modifiez d'abord leurs variantes.`);
  }
  const maintenant = new Date().toISOString();
  executer("UPDATE valeurs_attribut SET supprime = 1, synchronise = 0, date_modification = ? WHERE id = ?", [maintenant, id]);
  sauvegarder();
}

/** Nombre d'articles qui utilisent chaque unité / chaque attribut (Réglages → Paramètres). */
export interface UsagesCatalogue {
  unites: Record<string, number>;
  attributs: Record<string, number>;
}

export function usagesCatalogue(boutiqueId: string): UsagesCatalogue {
  const unites: Record<string, number> = {};
  for (const l of tousLesResultats<{ id: string; n: number }>(
    `SELECT unite_id as id, COUNT(*) as n FROM produits
     WHERE boutique_id = ? AND supprime = 0 AND unite_id IS NOT NULL GROUP BY unite_id`,
    [boutiqueId],
  )) {
    unites[l.id] = Number(l.n);
  }
  const attributs: Record<string, number> = {};
  for (const l of tousLesResultats<{ id: string; n: number }>(
    `SELECT va.attribut_id as id, COUNT(DISTINCT v.produit_id) as n
     FROM variante_valeurs vv
     JOIN valeurs_attribut va ON va.id = vv.valeur_attribut_id
     JOIN variantes v ON v.id = vv.variante_id AND v.supprime = 0
     JOIN produits p ON p.id = v.produit_id AND p.supprime = 0
     WHERE p.boutique_id = ? AND vv.supprime = 0
     GROUP BY va.attribut_id`,
    [boutiqueId],
  )) {
    attributs[l.id] = Number(l.n);
  }
  return { unites, attributs };
}

// --- Vente au détail : lien entre un article de gros (carton) et son article de détail (paquet) ---

export interface LienDetail {
  varianteId: string;
  nom: string;
  /** Unité de cet article lié (« paquet », « carton »…), vide si non renseignée. */
  unite: string;
  /** Combien d'unités de détail contient un article de gros. */
  quantite: number;
}

export interface InfoDetail {
  /** Article de détail de cet article (s'il se détaille). */
  detail: LienDetail | null;
  /** Article de gros dont cet article est le détail (s'il y en a un). */
  gros: LienDetail | null;
  /** Unité de l'article consulté lui-même. */
  uniteArticle: string;
}

export function infoDetailVariante(varianteId: string): InfoDetail {
  const detail = unResultat<LienDetail>(
    `SELECT d.id as varianteId, p.nom as nom, v.quantite_detail as quantite, COALESCE(u.nom, '') as unite
     FROM variantes v JOIN variantes d ON d.id = v.variante_detail_id JOIN produits p ON p.id = d.produit_id
     LEFT JOIN unites u ON u.id = p.unite_id
     WHERE v.id = ? AND d.supprime = 0`,
    [varianteId],
  );
  const gros = unResultat<LienDetail>(
    `SELECT v.id as varianteId, p.nom as nom, v.quantite_detail as quantite, COALESCE(u.nom, '') as unite
     FROM variantes v JOIN produits p ON p.id = v.produit_id LEFT JOIN unites u ON u.id = p.unite_id
     WHERE v.variante_detail_id = ? AND v.supprime = 0 AND p.supprime = 0
     ORDER BY v.date_creation LIMIT 1`,
    [varianteId],
  );
  const uniteArticle =
    unResultat<{ nom: string }>(
      `SELECT COALESCE(u.nom, '') as nom FROM variantes v JOIN produits p ON p.id = v.produit_id
       LEFT JOIN unites u ON u.id = p.unite_id WHERE v.id = ?`,
      [varianteId],
    )?.nom ?? "";
  return {
    detail: detail ? { ...detail, quantite: Number(detail.quantite) } : null,
    gros: gros ? { ...gros, quantite: Number(gros.quantite) } : null,
    uniteArticle,
  };
}

/** Relie (ou délie, avec null) un article de gros à son article de détail. */
export function definirArticleDetail(varianteGrosId: string, varianteDetailId: string | null, quantite: number | null): void {
  if (varianteDetailId) {
    if (varianteDetailId === varianteGrosId) throw new ErreurProduit("Un article ne peut pas être son propre détail.");
    if (!(quantite !== null && quantite > 1)) {
      throw new ErreurProduit("Indiquez combien d'unités de détail contient un article (au moins 2).");
    }
    // Pas de boucle : en suivant la chaîne des détails depuis le nouvel article, on ne doit jamais retomber sur celui-ci.
    let courant: string | null = varianteDetailId;
    for (let i = 0; courant && i < 20; i++) {
      if (courant === varianteGrosId) throw new ErreurProduit("Ce lien créerait une boucle entre les articles.");
      courant =
        unResultat<{ suivant: string | null }>("SELECT variante_detail_id as suivant FROM variantes WHERE id = ?", [courant])
          ?.suivant ?? null;
    }
  }
  executer(
    "UPDATE variantes SET variante_detail_id = ?, quantite_detail = ?, synchronise = 0, date_modification = ? WHERE id = ?",
    [varianteDetailId, varianteDetailId ? quantite : null, new Date().toISOString(), varianteGrosId],
  );
  sauvegarder();
}

export interface ParametresArticleDetail {
  varianteGrosId: string;
  nom: string;
  prixVente: number;
  quantite: number;
  /** Unité de l'article de détail (« paquet »…). */
  uniteId?: string | null;
}

/** Crée l'article de détail (même catégorie que l'article de gros) et le relie. */
export function creerArticleDetail(params: ParametresArticleDetail): string {
  const gros = unResultat<{ boutique_id: string; categorie_id: string | null; prix_achat: number }>(
    `SELECT p.boutique_id as boutique_id, p.categorie_id as categorie_id, v.prix_achat as prix_achat
     FROM variantes v JOIN produits p ON p.id = v.produit_id WHERE v.id = ?`,
    [params.varianteGrosId],
  );
  if (!gros) throw new ErreurProduit("Article introuvable.");
  if (!(params.quantite > 1)) throw new ErreurProduit("Indiquez combien d'unités de détail contient un article (au moins 2).");
  const { varianteId } = creerProduit({
    boutiqueId: gros.boutique_id,
    nom: params.nom.trim(),
    categorieId: gros.categorie_id,
    uniteId: params.uniteId ?? null,
    prixAchat: Math.round(Number(gros.prix_achat) / params.quantite),
    prixVente: params.prixVente,
  });
  definirArticleDetail(params.varianteGrosId, varianteId, params.quantite);
  return varianteId;
}
