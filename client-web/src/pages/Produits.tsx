import { useEffect, useMemo, useRef, useState } from "react";
import { creerArticleDeDetail } from "../components/VenteAuDetail";
import { PanneauVenteAuDetail } from "../components/VenteAuDetail";
import type { CSSProperties } from "react";

import type { Session } from "../api";
import ChampMontant from "../components/ChampMontant";
import ChoixPhoto, { CellulePhoto, Vignette } from "../components/ChoixPhoto";
import type { PhotoArticle } from "../lib/photo";
import ModaleConfirmation from "../components/ModaleConfirmation";
import ModaleRecette from "../components/ModaleRecette";
import { formaterMontant } from "../lib/formatage";
import { useDevise } from "../contexts/DeviseContext";
import BoutonsExport from "../components/BoutonsExport";
import type { ColonneExport } from "../lib/export";
import { listerDepots, type DepotResume } from "../services/catalogue";
import {
  creerCategorie,
  creerProduit,
  creerValeurAttribut,
  creerVariante,
  definirPhotoProduit,
  definirPhotoVariante,
  ErreurProduit,
  listerAttributs,
  listerCategories,
  listerValeursAttribut,
  modifierCategorie,
  modifierProduit,
  modifierVariante,
  obtenirProduit,
  prochaineReferenceProduit,
  supprimerCategorie,
  supprimerProduit,
  listerProduits as listerProduitsLocal,
  listerUnites,
  type ProduitDetail,
  type ProduitResume,
  type ReferenceNommee,
  type ArticleCategorie,
  type CategorieDetail,
  listerArticlesCategorie,
  listerArticlesBoutique,
  listerCategoriesDetail,
  type UniteResume,
  type ValeurAttributResume,
  type VarianteResume,
} from "../services/produits";
import { creerMouvementManuel, ErreurStock, listerMouvementsParProduit, type MouvementResume } from "../services/stock";
import { listerVentesParProduit, type LigneVenteHistorique } from "../services/ventes";
import { libelleStatutVente } from "../lib/libelles";
import { useFabricationPropre } from "../hooks/useFabricationPropre";
import { tuileFiltre } from "../lib/tuileFiltre";
import Icone from "../components/Icone";

/**
 * Port de client-electron/src/pages/Produits.tsx : gestion du catalogue
 * (produits, variantes, catégories, unités) — local d'abord (IndexedDB),
 * synchronisé en tâche de fond comme le reste de l'application (voir
 * services/produits.ts, miroir de electron/services/produits.ts).
 *
 * Variantes multi-attributs (Taille/Couleur...) + aperçu de référence
 * (2026-08-22, parité Electron) : LigneNouvelleVariante dans DetailProduit,
 * colonnes Code-barres/Attributs affichées seulement si au moins une variante
 * du produit les utilise (comme côté Electron), et referenceApercu dans
 * FormulaireProduitsGroupe.
 *
 * Non repris ici par rapport à l'Electron (à ajouter dans une phase ultérieure si
 * besoin) : historique des mouvements/ventes dans la fiche produit (onglets
 * "Historique des mouvements de stock" / "Historique des ventes").
 */

function FormulaireEditionProduit({
  produit,
  categories,
  unites,
  onAnnuler,
  onModifie,
}: {
  produit: ProduitDetail;
  categories: ReferenceNommee[];
  unites: UniteResume[];
  onAnnuler: () => void;
  onModifie: () => void;
}) {
  const [nom, setNom] = useState(produit.nom);
  const [categorieId, setCategorieId] = useState(produit.categorieId ?? "");
  const [uniteId, setUniteId] = useState(produit.uniteId ?? "");
  const [description, setDescription] = useState(produit.description);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function enregistrer() {
    setErreur(null);
    if (!nom.trim()) {
      setErreur("Le nom est requis.");
      return;
    }
    setEnCours(true);
    try {
      await modifierProduit(produit.id, {
        nom: nom.trim(),
        categorieId: categorieId || null,
        uniteId: uniteId || null,
        description,
      });
      onModifie();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <tr className="ligne-edition">
      <td data-label="Désignation">
        <input value={nom} onChange={(e) => setNom(e.target.value)} autoFocus />
      </td>
      <td data-label="Catégorie">
        <select value={categorieId} onChange={(e) => setCategorieId(e.target.value)}>
          <option value=""></option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}
            </option>
          ))}
        </select>
      </td>
      <td data-label="Unité">
        <select value={uniteId} onChange={(e) => setUniteId(e.target.value)}>
          <option value=""></option>
          {unites.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nom}
            </option>
          ))}
        </select>
      </td>
      <td data-label="Description">
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
      </td>
      <td>
        {erreur && <div className="message-erreur">{erreur}</div>}
        <span className="actions-ligne">
          <button type="button" className="bouton-primaire" onClick={enregistrer} disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
          <button type="button" className="lien" onClick={onAnnuler}>
            Annuler
          </button>
        </span>
      </td>
    </tr>
  );
}

function FormulaireAjoutStock({
  varianteId,
  depots,
  utilisateurId,
  onAnnuler,
  onAjoute,
}: {
  varianteId: string;
  depots: DepotResume[];
  utilisateurId: string | null;
  onAnnuler: () => void;
  onAjoute: () => void;
}) {
  const [depotId, setDepotId] = useState(depots[0]?.id ?? "");
  const [quantite, setQuantite] = useState("1");
  const [motif, setMotif] = useState("Stock initial");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    if (!depotId) {
      setErreur("Choisissez un dépôt.");
      return;
    }
    const quantiteNombre = Number(quantite);
    if (!quantiteNombre || quantiteNombre <= 0) {
      setErreur("Quantité invalide.");
      return;
    }
    setEnCours(true);
    try {
      await creerMouvementManuel({
        varianteId,
        depotId,
        type: "entree",
        quantite: quantiteNombre,
        motif,
        utilisateurId,
        referenceType: "catalogue.Variante",
        referenceId: varianteId,
      });
      onAjoute();
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="formulaire-inline formulaire-ajout-stock">
      {erreur && <div className="message-erreur">{erreur}</div>}
      <select value={depotId} onChange={(e) => setDepotId(e.target.value)}>
        {depots.map((d) => (
          <option key={d.id} value={d.id}>
            {d.nom}
          </option>
        ))}
      </select>
      <input type="number" min={0.01} step="any" value={quantite} onChange={(e) => setQuantite(e.target.value)} autoFocus />
      <input placeholder="Motif" value={motif} onChange={(e) => setMotif(e.target.value)} />
      <button type="submit" disabled={enCours}>
        {enCours ? "Ajout…" : "Ajouter"}
      </button>
      <button type="button" className="lien" onClick={onAnnuler}>
        Annuler
      </button>
    </form>
  );
}

function LigneNouvelleVariante({
  produitId,
  session,
  afficherCodeBarres,
  afficherAttributs,
  peutVoirCout,
  nombreColonnes,
  onAnnuler,
  onCree,
}: {
  produitId: string;
  session: Session;
  afficherCodeBarres: boolean;
  afficherAttributs: boolean;
  peutVoirCout: boolean;
  nombreColonnes: number;
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const peutModifierPrix = !!session.permissions.modifier_prix;

  const [attributs, setAttributs] = useState<ReferenceNommee[]>([]);
  const [valeursParAttribut, setValeursParAttribut] = useState<Record<string, ValeurAttributResume[]>>({});
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [nouvelleValeur, setNouvelleValeur] = useState<Record<string, string>>({});
  const [codeBarres, setCodeBarres] = useState("");
  const [prixAchat, setPrixAchat] = useState("0");
  const [prixVente, setPrixVente] = useState("0");
  const [seuilAlerte, setSeuilAlerte] = useState("0");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const sousPrixAchat = Number(prixVente) > 0 && Number(prixAchat) > 0 && Number(prixVente) < Number(prixAchat);

  useEffect(() => {
    listerAttributs(session.boutiqueId).then(async (liste) => {
      setAttributs(liste);
      const valeurs: Record<string, ValeurAttributResume[]> = {};
      for (const a of liste) {
        valeurs[a.id] = await listerValeursAttribut(a.id);
      }
      setValeursParAttribut(valeurs);
    });
  }, [session.boutiqueId]);

  async function ajouterValeur(attributId: string) {
    const valeur = (nouvelleValeur[attributId] || "").trim();
    if (!valeur) return;
    const id = await creerValeurAttribut(attributId, valeur);
    const liste = await listerValeursAttribut(attributId);
    setValeursParAttribut((actuel) => ({ ...actuel, [attributId]: liste }));
    setSelection((actuel) => ({ ...actuel, [attributId]: id }));
    setNouvelleValeur((actuel) => ({ ...actuel, [attributId]: "" }));
  }

  async function creer() {
    setErreur(null);
    setEnCours(true);
    try {
      const valeurAttributIds = Object.values(selection).filter(Boolean);
      await creerVariante({
        produitId,
        codeBarres,
        prixAchat: Number(prixAchat) || 0,
        prixVente: Number(prixVente) || 0,
        seuilAlerte: Number(seuilAlerte) || 0,
        valeurAttributIds,
      });
      onCree();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <>
      <tr className="ligne-edition">
        <td data-label="Référence" className="reference-auto">Auto</td>
        {afficherCodeBarres && (
          <td data-label="Code-barres">
            <input value={codeBarres} onChange={(e) => setCodeBarres(e.target.value)} autoFocus />
          </td>
        )}
        {afficherAttributs && <td data-label="Attributs" className="reference-auto">Auto</td>}
        {peutVoirCout && (
          <td data-label="Prix d'achat">
            <ChampMontant value={prixAchat} disabled={!peutModifierPrix} onChange={setPrixAchat} />
          </td>
        )}
        <td data-label="Prix de vente">
          <ChampMontant
            className={sousPrixAchat ? "champ-invalide" : undefined}
            value={prixVente}
            disabled={!peutModifierPrix}
            onChange={setPrixVente}
          />
          {sousPrixAchat && (
            <span className="badge-rupture" title="Le prix de vente est inférieur au prix d'achat">
              <Icone nom="attention" />
            </span>
          )}
        </td>
        <td data-label="Seuil">
          <input type="number" min={0} step="any" value={seuilAlerte} onChange={(e) => setSeuilAlerte(e.target.value)} />
        </td>
        <td data-label="Stock" className="reference-auto">0</td>
        <td className="colonne-actions-variante">
          {erreur && <div className="message-erreur">{erreur}</div>}
          <span className="actions-ligne">
            <button type="button" className="bouton-primaire" onClick={creer} disabled={enCours}>
              {enCours ? "Création…" : "Créer"}
            </button>
            <button type="button" className="lien" onClick={onAnnuler}>
              Annuler
            </button>
          </span>
        </td>
      </tr>
      {attributs.length > 0 && (
        <tr>
          <td colSpan={nombreColonnes}>
            {attributs.map((a) => (
              <div key={a.id} className="ligne-attribut">
                <label>
                  {a.nom}
                  <select
                    value={selection[a.id] || ""}
                    onChange={(e) => setSelection((s) => ({ ...s, [a.id]: e.target.value }))}
                  >
                    <option value=""></option>
                    {(valeursParAttribut[a.id] || []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.valeur}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  placeholder={`Nouvelle valeur (${a.nom})`}
                  value={nouvelleValeur[a.id] || ""}
                  onChange={(e) => setNouvelleValeur((n) => ({ ...n, [a.id]: e.target.value }))}
                />
                <button type="button" className="bouton-primaire" onClick={() => ajouterValeur(a.id)}>
                  + Ajouter
                </button>
              </div>
            ))}
          </td>
        </tr>
      )}
    </>
  );
}

function LigneEditionVariante({
  index,
  variante,
  peutVoirCout,
  peutModifierPrix,
  afficherCodeBarres,
  afficherAttributs,
  onAnnuler,
  onModifie,
}: {
  index: number;
  variante: VarianteResume;
  peutVoirCout: boolean;
  peutModifierPrix: boolean;
  afficherCodeBarres: boolean;
  afficherAttributs: boolean;
  onAnnuler: () => void;
  onModifie: () => void;
}) {
  const [reference, setReference] = useState(variante.reference);
  const [codeBarres, setCodeBarres] = useState(variante.codeBarres);
  const [prixAchat, setPrixAchat] = useState(String(variante.prixAchat ?? 0));
  const [prixVente, setPrixVente] = useState(String(variante.prixVente));
  const [seuilAlerte, setSeuilAlerte] = useState(String(variante.seuilAlerte));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const sousPrixAchat = Number(prixVente) > 0 && Number(prixAchat) > 0 && Number(prixVente) < Number(prixAchat);

  async function enregistrer() {
    setErreur(null);
    setEnCours(true);
    try {
      await modifierVariante(variante.id, {
        reference,
        codeBarres,
        prixAchat: Number(prixAchat) || 0,
        prixVente: Number(prixVente) || 0,
        seuilAlerte: Number(seuilAlerte) || 0,
      });
      onModifie();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <tr className="ligne-edition">
      <td data-label="N°">{index}</td>
      <td data-label="Référence">
        <input value={reference} onChange={(e) => setReference(e.target.value)} autoFocus />
      </td>
      {afficherCodeBarres && (
        <td data-label="Code-barres">
          <input value={codeBarres} onChange={(e) => setCodeBarres(e.target.value)} />
        </td>
      )}
      {afficherAttributs && <td data-label="Attributs">{variante.valeurs.join(", ") || ""}</td>}
      {peutVoirCout && (
        <td data-label="Prix d'achat">
          <ChampMontant value={prixAchat} disabled={!peutModifierPrix} onChange={setPrixAchat} />
        </td>
      )}
      <td data-label="Prix de vente">
        <ChampMontant
          className={sousPrixAchat ? "champ-invalide" : undefined}
          value={prixVente}
          disabled={!peutModifierPrix}
          onChange={setPrixVente}
        />
        {sousPrixAchat && (
          <span className="badge-rupture" title="Le prix de vente est inférieur au prix d'achat">
            <Icone nom="attention" />
          </span>
        )}
      </td>
      <td data-label="Seuil">
        <input type="number" min={0} step="any" value={seuilAlerte} onChange={(e) => setSeuilAlerte(e.target.value)} />
      </td>
      <td data-label="Stock">{variante.quantiteStock}</td>
      <td className="colonne-actions-variante">
        {erreur && <div className="message-erreur">{erreur}</div>}
        <span className="actions-ligne">
          <button type="button" className="bouton-primaire" onClick={enregistrer} disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
          <button type="button" className="lien" onClick={onAnnuler}>
            Annuler
          </button>
        </span>
      </td>
    </tr>
  );
}

function DetailProduit({
  produitId,
  session,
  categories,
  unites,
  depots,
  onFermer,
}: {
  produitId: string;
  session: Session;
  categories: ReferenceNommee[];
  unites: UniteResume[];
  depots: DepotResume[];
  onFermer: () => void;
}) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const peutVoirCout = !!session.permissions.voir_benefices_achat;
  // Ajout de stock depuis la fiche : réservé aux boutiques qui fabriquent
  // (voir hooks/useFabricationPropre.ts) — les autres passent par les Achats.
  const fabricationPropre = useFabricationPropre(session.boutiqueId);
  const peutModifierPrix = !!session.permissions.modifier_prix;

  const [produit, setProduit] = useState<ProduitDetail | null>(null);
  const [modifierInfos, setModifierInfos] = useState(false);
  const [recetteVariante, setRecetteVariante] = useState<{ id: string; nom: string; prixVente: number } | null>(null);
  const [afficherFormVariante, setAfficherFormVariante] = useState(false);
  const [varianteEnEdition, setVarianteEnEdition] = useState<string | null>(null);
  const [varianteAjoutStock, setVarianteAjoutStock] = useState<string | null>(null);
  const [messageStock, setMessageStock] = useState<string | null>(null);
  const [mouvements, setMouvements] = useState<MouvementResume[]>([]);
  const [ventesHistorique, setVentesHistorique] = useState<LigneVenteHistorique[]>([]);
  const [pageDetail, setPageDetail] = useState<"details" | "mouvements" | "ventes" | "detail">("details");

  /** Photo de l'article (null = la retirer). Une erreur remonte au sélecteur, qui l'affiche. */
  async function enregistrerPhotoProduit(photo: PhotoArticle | null) {
    if (!produit) return;
    await definirPhotoProduit(produit.id, photo);
    await rafraichir();
  }

  /** Photo propre à une variante (null = la retirer : celle de l'article s'affiche). */
  async function enregistrerPhotoVariante(varianteId: string, photo: PhotoArticle | null) {
    await definirPhotoVariante(varianteId, photo);
    await rafraichir();
  }

  async function rafraichir() {
    const resultat = await obtenirProduit(produitId);
    if (resultat) setProduit(resultat);
  }

  useEffect(() => {
    rafraichir();
    listerMouvementsParProduit(produitId, 50).then(setMouvements);
    listerVentesParProduit(produitId, 500).then(setVentesHistorique);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produitId]);

  const afficherCodeBarres = !!produit?.variantes.some((v) => v.codeBarres);
  const afficherAttributs = !!produit?.variantes.some((v) => v.valeurs.length > 0);
  const nombreColonnes =
    1 + // N°
    1 + // Référence
    (afficherCodeBarres ? 1 : 0) +
    (afficherAttributs ? 1 : 0) +
    (peutVoirCout ? 1 : 0) +
    1 + // Prix de vente
    1 + // Seuil
    1 + // Stock
    (peutGerer ? 1 : 0);

  const devise = useDevise();
  // Chiffres de la fiche : toutes variantes, tous dépôts.
  const variantesFiche = produit?.variantes ?? [];
  const stockTotal = variantesFiche.reduce((t, v) => t + v.quantiteStock, 0);
  const valeurStockFiche = variantesFiche.reduce((t, v) => t + v.quantiteStock * (v.prixAchat ?? 0), 0);
  const margesUnitaires = variantesFiche.map((v) => v.prixVente - (v.prixAchat ?? 0));
  const margeMin = margesUnitaires.length > 0 ? Math.min(...margesUnitaires) : 0;
  const margeMax = margesUnitaires.length > 0 ? Math.max(...margesUnitaires) : 0;
  const premiereVariante = variantesFiche[0];
  const tauxMargeFiche =
    premiereVariante && premiereVariante.prixVente > 0 ? Math.round((margeMin / premiereVariante.prixVente) * 100) : 0;
  const depuis30Jours = Date.now() - 30 * 86_400_000;
  const vendus30Jours = ventesHistorique
    .filter((l) => l.statut !== "annulee" && new Date(l.dateCreation).getTime() >= depuis30Jours)
    .reduce((t, l) => t + l.quantite, 0);

  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <div className="modale-entete">
          <h3>{produit ? produit.nom : "Article"}</h3>
          <button type="button" className="lien bouton-retour" onClick={onFermer}>
            ← Retour
          </button>
        </div>
        <div className="modale-avec-menu">
          <nav className="menu-modale">
            <button
              type="button"
              className={pageDetail === "details" ? "actif" : ""}
              onClick={() => setPageDetail("details")}
            >
              <span className="icone-menu-modale"><Icone nom="modifier" /></span>
              Détails
            </button>
            <button
              type="button"
              className={pageDetail === "mouvements" ? "actif" : ""}
              onClick={() => setPageDetail("mouvements")}
            >
              <span className="icone-menu-modale"><Icone nom="synchroniser" /></span>
              Mouvements de stock
              <span className="compteur-menu-modale">{mouvements.length}</span>
            </button>
            <button
              type="button"
              className={pageDetail === "ventes" ? "actif" : ""}
              onClick={() => setPageDetail("ventes")}
            >
              <span className="icone-menu-modale"><Icone nom="caisse" /></span>
              Ventes
              <span className="compteur-menu-modale">{ventesHistorique.length}</span>
            </button>
            <button
              type="button"
              className={pageDetail === "detail" ? "actif" : ""}
              onClick={() => setPageDetail("detail")}
            >
              <span className="icone-menu-modale"><Icone nom="couper" /></span>
              Vente au détail
            </button>
          </nav>
        <div className="modale-corps">
          {!produit ? (
            <p>Chargement…</p>
          ) : (
            <div className="detail-produit-modale-scroll">
              <div className="tuiles-fiche">
                <div className={`tuile-fiche${stockTotal <= 0 ? " tuile-fiche--alerte" : ""}`}>
                  <span className="sous-info">Stock total</span>
                  <strong>{formaterMontant(stockTotal)}</strong>
                </div>
                {peutVoirCout && (
                  <>
                    <div className="tuile-fiche">
                      <span className="sous-info">Valeur du stock</span>
                      <strong className="nowrap">
                        {formaterMontant(valeurStockFiche)} {devise}
                      </strong>
                    </div>
                    <div className={`tuile-fiche${margeMin < 0 ? " tuile-fiche--alerte" : ""}`}>
                      <span className="sous-info">Marge unitaire</span>
                      <strong className="nowrap">
                        {margeMin === margeMax
                          ? `${formaterMontant(margeMin)} ${devise} (${tauxMargeFiche} %)`
                          : `${formaterMontant(margeMin)} à ${formaterMontant(margeMax)} ${devise}`}
                      </strong>
                    </div>
                  </>
                )}
                <div className="tuile-fiche">
                  <span className="sous-info">Vendus sur 30 jours</span>
                  <strong>{formaterMontant(vendus30Jours)}</strong>
                </div>
              </div>

              {pageDetail === "details" && (
              <>
              {modifierInfos ? (
                <>
              <h4>Informations</h4>
              <div className="zone-tableau-scroll zone-tableau-scroll-modale">
                <table className="tableau-catalogue carte-mobile">
                  <thead>
                    <tr>
                      <th>Désignation</th>
                      <th>Catégorie</th>
                      <th>Unité</th>
                      <th>Description</th>
                      {peutGerer && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {modifierInfos ? (
                      <FormulaireEditionProduit
                        produit={produit}
                        categories={categories}
                        unites={unites}
                        onAnnuler={() => setModifierInfos(false)}
                        onModifie={() => {
                          setModifierInfos(false);
                          rafraichir();
                        }}
                      />
                    ) : (
                      <tr>
                        <td data-label="Désignation">{produit.nom}</td>
                        <td data-label="Catégorie">{produit.categorieNom || ""}</td>
                        <td data-label="Unité">{produit.uniteNom || ""}</td>
                        <td data-label="Description">{produit.description || ""}</td>
                        {peutGerer && (
                          <td>
                            <button type="button" onClick={() => setModifierInfos(true)}>
                              Modifier
                            </button>
                          </td>
                        )}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
                </>
              ) : (
                <div className="fiche-infos-produit">
                  {(peutGerer || produit.photoGrande) && (
                    <ChoixPhoto
                      photo={produit.photoGrande}
                      taille="grande"
                      libelle="Photo de l'article"
                      desactive={!peutGerer}
                      onChoisie={(photo) => enregistrerPhotoProduit(photo)}
                      onRetiree={peutGerer ? () => enregistrerPhotoProduit(null) : undefined}
                    />
                  )}
                  <div>
                    <span className="sous-info">Catégorie</span>
                    <strong>{produit.categorieNom || "—"}</strong>
                  </div>
                  <div>
                    <span className="sous-info">Unité</span>
                    <strong>{produit.uniteNom || "—"}</strong>
                  </div>
                  <div className="fiche-infos-description">
                    <span className="sous-info">Description</span>
                    <span>{produit.description || "—"}</span>
                  </div>
                  {peutGerer && (
                    <button type="button" onClick={() => setModifierInfos(true)}>
                      <Icone nom="modifier" /> Modifier
                    </button>
                  )}
                </div>
              )}

              <div className="entete-section-tableau">
                <h4>Variantes</h4>
                {peutGerer && !afficherFormVariante && (
                  <button type="button" className="bouton-ajouter-variante" onClick={() => setAfficherFormVariante(true)}>
                    + Ajouter une variante
                  </button>
                )}
              </div>
              {messageStock && <p className="note-aide">{messageStock}</p>}
              <div className="zone-tableau-scroll zone-tableau-scroll-modale">
                <table className="tableau-catalogue carte-mobile">
                  <thead>
                    <tr>
                      <th>N°</th>
                      <th>Référence</th>
                      {afficherCodeBarres && <th>Code-barres</th>}
                      {afficherAttributs && <th>Attributs</th>}
                      {peutVoirCout && <th>Prix d'achat</th>}
                      <th>Prix de vente</th>
                      <th>Seuil</th>
                      <th>Stock</th>
                      {peutGerer && <th className="colonne-actions-variante">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {produit.variantes.map((v, index) => {
                      if (varianteEnEdition === v.id) {
                        return (
                          <LigneEditionVariante
                            key={v.id}
                            index={index + 1}
                            variante={v}
                            peutVoirCout={peutVoirCout}
                            peutModifierPrix={peutModifierPrix}
                            afficherCodeBarres={afficherCodeBarres}
                            afficherAttributs={afficherAttributs}
                            onAnnuler={() => setVarianteEnEdition(null)}
                            onModifie={() => {
                              setVarianteEnEdition(null);
                              rafraichir();
                            }}
                          />
                        );
                      }
                      return (
                        <tr key={v.id}>
                          <td data-label="N°">{index + 1}</td>
                          <td data-label="Référence">
                            <span className="reference-avec-photo">
                              {produit.variantes.length > 1 && (peutGerer || v.vignette || produit.vignette) && (
                                <ChoixPhoto
                                  photo={v.vignette}
                                  heritee={produit.vignette}
                                  taille="petite"
                                  libelle="Photo de la variante"
                                  desactive={!peutGerer}
                                  onChoisie={(photo) => enregistrerPhotoVariante(v.id, photo)}
                                  onRetiree={peutGerer ? () => enregistrerPhotoVariante(v.id, null) : undefined}
                                />
                              )}
                              {v.reference || ""}
                            </span>
                          </td>
                          {afficherCodeBarres && <td data-label="Code-barres">{v.codeBarres || ""}</td>}
                          {afficherAttributs && <td data-label="Attributs">{v.valeurs.join(", ") || ""}</td>}
                          {peutVoirCout && (
                            <td data-label="Prix d'achat" className="nowrap">
                              {formaterMontant(v.prixAchat ?? 0)} {devise}
                            </td>
                          )}
                          <td data-label="Prix de vente" className="nowrap">
                            {formaterMontant(v.prixVente)} {devise}
                          </td>
                          <td data-label="Seuil">{v.seuilAlerte}</td>
                          <td data-label="Stock">
                            {v.quantiteStock <= 0 ? (
                              <span className="badge-rupture">Rupture</span>
                            ) : (
                              <strong
                                className={v.quantiteStock <= v.seuilAlerte ? "texte-erreur" : undefined}
                                title={v.quantiteStock <= v.seuilAlerte ? "Sous le seuil d'alerte" : undefined}
                              >
                                {formaterMontant(v.quantiteStock)}
                              </strong>
                            )}
                          </td>
                          {peutGerer && (
                            <td className="colonne-actions-variante">
                              <span className="actions-ligne">
                                <button type="button" onClick={() => setVarianteEnEdition(v.id)}>
                                  Modifier
                                </button>
                                {fabricationPropre && (
                                  <button
                                    type="button"
                                    className="bouton-ajouter-stock-ligne"
                                    onClick={() => setVarianteAjoutStock(v.id)}
                                  >
                                    + Ajouter du stock
                                  </button>
                                )}
                                {fabricationPropre && (
                                  <button
                                    type="button"
                                    title="Ingrédients pour fabriquer cet article (sortis du stock à la fabrication)"
                                    onClick={() =>
                                      setRecetteVariante({
                                        id: v.id,
                                        nom: `${produit.nom}${v.reference ? ` (${v.reference})` : ""}`,
                                        prixVente: v.prixVente,
                                      })
                                    }
                                  >
                                    <Icone nom="recette" /> Recette
                                  </button>
                                )}
                              </span>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    {afficherFormVariante && (
                      <LigneNouvelleVariante
                        produitId={produit.id}
                        session={session}
                        afficherCodeBarres={afficherCodeBarres}
                        afficherAttributs={afficherAttributs}
                        peutVoirCout={peutVoirCout}
                        nombreColonnes={nombreColonnes}
                        onAnnuler={() => setAfficherFormVariante(false)}
                        onCree={() => {
                          setAfficherFormVariante(false);
                          rafraichir();
                        }}
                      />
                    )}
                    {varianteAjoutStock &&
                      produit.variantes.some((v) => v.id === varianteAjoutStock) && (
                        <tr>
                          <td colSpan={nombreColonnes}>
                            <FormulaireAjoutStock
                              varianteId={varianteAjoutStock}
                              depots={depots}
                              utilisateurId={session.utilisateurId}
                              onAnnuler={() => setVarianteAjoutStock(null)}
                              onAjoute={() => {
                                setVarianteAjoutStock(null);
                                setMessageStock("Stock ajouté.");
                                rafraichir();
                              }}
                            />
                          </td>
                        </tr>
                      )}
                    {Array.from({ length: Math.max(0, 10 - produit.variantes.length) }).map((_, i) => (
                      <tr key={`vide-${i}`} className="ligne-groupe-vide">
                        <td>&nbsp;</td>
                        <td>&nbsp;</td>
                        {afficherCodeBarres && <td>&nbsp;</td>}
                        {afficherAttributs && <td>&nbsp;</td>}
                        {peutVoirCout && <td>&nbsp;</td>}
                        <td>&nbsp;</td>
                        <td>&nbsp;</td>
                        <td>&nbsp;</td>
                        {peutGerer && <td className="colonne-actions-variante">&nbsp;</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
              )}

              {pageDetail === "mouvements" && (
                <div className="zone-tableau-scroll zone-tableau-scroll-modale">
                  <table className="tableau-catalogue carte-mobile">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Dépôt</th>
                        <th>Type</th>
                        <th>Quantité</th>
                        <th>Motif</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mouvements.map((m) => (
                        <tr key={m.id}>
                          <td data-label="Date">{new Date(m.dateCreation).toLocaleString("fr-FR")}</td>
                          <td data-label="Dépôt">{m.depotNom}</td>
                          <td data-label="Type">{m.type === "entree" ? "Entrée" : m.type === "sortie" ? "Sortie" : "Ajustement"}</td>
                          <td data-label="Quantité">{m.quantite}</td>
                          <td data-label="Motif">{m.motif || ""}</td>
                        </tr>
                      ))}
                      {mouvements.length === 0 && (
                        <tr>
                          <td colSpan={5} className="liste-vide">
                            Aucun mouvement de stock.
                          </td>
                        </tr>
                      )}
                      {Array.from({ length: Math.max(0, 10 - Math.max(1, mouvements.length)) }).map((_, i) => (
                        <tr key={`vide-${i}`} className="ligne-groupe-vide">
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {pageDetail === "detail" && produit.variantes[0] && (
                <PanneauVenteAuDetail
                  session={session}
                  varianteId={produit.variantes[0].id}
                  nomArticle={produit.nom}
                  onModifie={rafraichir}
                />
              )}

              {pageDetail === "ventes" && (
                <div className="zone-tableau-scroll zone-tableau-scroll-modale">
                  <table className="tableau-catalogue carte-mobile">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Vente</th>
                        <th>Client</th>
                        <th>Statut</th>
                        <th>Qté</th>
                        <th>Prix de vente</th>
                        <th>Sous-total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ventesHistorique.map((l, index) => (
                        <tr key={`${l.venteId}-${index}`}>
                          <td data-label="Date">{new Date(l.dateCreation).toLocaleString("fr-FR")}</td>
                          <td data-label="Vente">{l.venteNumero}</td>
                          <td data-label="Client">{l.clientNom ?? ""}</td>
                          <td data-label="Statut">
                            <span className={`badge-${l.statut}`}>{libelleStatutVente(l.statut)}</span>
                          </td>
                          <td data-label="Qté">{l.quantite}</td>
                          <td data-label="Prix de vente">{formaterMontant(l.prixUnitaire)}</td>
                          <td data-label="Sous-total">{formaterMontant(l.sousTotal)}</td>
                        </tr>
                      ))}
                      {ventesHistorique.length === 0 && (
                        <tr>
                          <td colSpan={7} className="liste-vide">
                            Aucune vente.
                          </td>
                        </tr>
                      )}
                      {Array.from({ length: Math.max(0, 10 - Math.max(1, ventesHistorique.length)) }).map((_, i) => (
                        <tr key={`vide-${i}`} className="ligne-groupe-vide">
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      </div>
      {recetteVariante && (
        <ModaleRecette
          boutiqueId={session.boutiqueId}
          varianteId={recetteVariante.id}
          nomArticle={recetteVariante.nom}
          prixVente={recetteVariante.prixVente}
          onFermer={() => setRecetteVariante(null)}
          onEnregistree={rafraichir}
        />
      )}
    </div>
  );
}

interface LigneProduitGroupe {
  id: string;
  nom: string;
  categorieId: string;
  categorieNom: string;
  uniteId: string;
  uniteNom: string;
  codeBarres: string;
  prixAchat: string;
  prixVente: string;
  seuilAlerte: string;
  quantiteInitiale: string;
  /** « Se vend aussi au détail » : l'article de détail à créer et relier. */
  detail: { quantite: number; uniteId: string; uniteNom: string; nom: string; prixVente: number } | null;
  /** Photo choisie (déjà réduite), enregistrée avec l'article. */
  photo: PhotoArticle | null;
}

/**
 * Création groupée (plusieurs articles en une fois), port de
 * client-electron/src/pages/Produits.tsx::FormulaireProduitsGroupe. La version
 * précédente (un seul article par ouverture du formulaire) laissait la moitié
 * inférieure du modal vide — les modals de l'app ont une hauteur fixe (88vh,
 * volontairement identique quel que soit le contenu, voir mémoire projet
 * "dimension_modals_fixe"), donc c'est le contenu qui doit remplir l'espace,
 * pas le modal qui doit rétrécir.
 */
/** Nom d'article comparable : sans accents, sans majuscules, espaces réduits (même règle que le service). */
function cleNomArticle(nom: string): string {
  return nom
    .trim()
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

/** Valeur du filtre « Dépôt » : articles jamais mis en stock dans aucun dépôt. */
const AUCUN_DEPOT = "__aucun__";

/**
 * Création d'articles dans sa propre modale, avec ses listes chargées : pour
 * « + Créer un article » du stock d'ouverture (EntreeStock.tsx).
 */
export function ModaleCreationArticle({
  session,
  onAnnuler,
  onCree,
}: {
  session: Session;
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const [categories, setCategories] = useState<ReferenceNommee[]>([]);
  const [unites, setUnites] = useState<UniteResume[]>([]);
  const [depots, setDepots] = useState<DepotResume[]>([]);
  useEffect(() => {
    listerCategories(session.boutiqueId).then(setCategories);
    listerUnites(session.boutiqueId).then(setUnites);
    listerDepots(session.boutiqueId).then(setDepots);
  }, [session.boutiqueId]);

  return (
    <div className="fond-modale" onClick={onAnnuler}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <FormulaireProduitsGroupe
          session={session}
          categories={categories}
          unites={unites}
          depots={depots}
          onAnnuler={onAnnuler}
          onCree={onCree}
        />
      </div>
    </div>
  );
}

function FormulaireProduitsGroupe({
  session,
  categories,
  unites,
  depots,
  onAnnuler,
  onCree,
}: {
  session: Session;
  categories: ReferenceNommee[];
  unites: UniteResume[];
  depots: DepotResume[];
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const peutModifierPrix = !!session.permissions.modifier_prix;

  const [depotId, setDepotId] = useState("");
  const [fenetreDepot, setFenetreDepot] = useState(false);
  const [fenetreEnCours, setFenetreEnCours] = useState(false);
  // Noms des articles déjà enregistrés, pour refuser un doublon dès « + Ajouter à la liste ».
  const [nomsExistants, setNomsExistants] = useState<string[]>([]);
  const [depotFenetre, setDepotFenetre] = useState("");
  const [erreurDepot, setErreurDepot] = useState<string | null>(null);

  const [nom, setNom] = useState("");
  const [categorieId, setCategorieId] = useState("");
  const [uniteId, setUniteId] = useState("");
  const [codeBarres, setCodeBarres] = useState("");
  const [prixAchat, setPrixAchat] = useState("0");
  const [prixVente, setPrixVente] = useState("0");
  const [seuilAlerte, setSeuilAlerte] = useState("0");
  const [quantiteInitiale, setQuantiteInitiale] = useState("0");
  const [photo, setPhoto] = useState<PhotoArticle | null>(null);
  const [avecDetail, setAvecDetail] = useState(false);
  const [detailQuantite, setDetailQuantite] = useState("");
  const [detailUniteId, setDetailUniteId] = useState("");
  const [detailNom, setDetailNom] = useState("");
  const [detailNomModifie, setDetailNomModifie] = useState(false);
  const [detailPrix, setDetailPrix] = useState("0");
  // Prix au détail proposé (prix du gros ÷ nombre d'unités) tant qu'il n'a pas été saisi à la main.
  const [detailPrixModifie, setDetailPrixModifie] = useState(false);
  useEffect(() => {
    if (detailPrixModifie) return;
    const quantite = Number(detailQuantite);
    setDetailPrix(quantite > 1 && Number(prixVente) > 0 ? String(Math.ceil(Number(prixVente) / quantite)) : "0");
  }, [detailQuantite, prixVente, detailPrixModifie]);
  const uniteDetailNom = unites.find((u) => u.id === detailUniteId)?.nom ?? "";
  const nomDetailPropose = nom.trim() ? `${nom.trim()} — ${uniteDetailNom ? uniteDetailNom.toLowerCase() : "détail"}` : "";
  const nomGros = unites.find((u) => u.id === uniteId)?.nom.toLowerCase() || "article";
  const nomUniteDetail = uniteDetailNom.toLowerCase() || "unités";
  const nomUniteDetailSingulier = uniteDetailNom.toLowerCase() || "unité";
  // Arrondi comme le prix d'achat de l'article de détail créé (creerArticleDetail).
  const coutUniteDetail = Number(detailQuantite) > 1 ? Math.round((Number(prixAchat) || 0) / Number(detailQuantite)) : 0;
  const margeUniteDetail = (Number(detailPrix) || 0) - coutUniteDetail;
  const totalAuDetail = (Number(detailQuantite) || 0) * (Number(detailPrix) || 0);
  const ecartDetailGros = totalAuDetail - (Number(prixVente) || 0);
  const [fenetreDetail, setFenetreDetail] = useState(false);
  const [erreurDetail, setErreurDetail] = useState<string | null>(null);

  function validerDetail() {
    if (!(Number(detailQuantite) > 1)) {
      setErreurDetail("Indiquez combien d'unités de détail il contient (au moins 2).");
      return;
    }
    if (!(detailNom || nomDetailPropose).trim()) {
      setErreurDetail("Donnez un nom à l'article de détail.");
      return;
    }
    setAvecDetail(true);
    setFenetreDetail(false);
  }

  const [lignes, setLignes] = useState<LigneProduitGroupe[]>([]);
  // Ligne de la liste rechargée dans le formulaire pour être corrigée (✏️), sinon null.
  const [ligneEnModificationId, setLigneEnModificationId] = useState<string | null>(null);
  // Colonne « Photo » de la liste en attente : dès qu'une ligne a une photo.
  const listeGroupeAvecPhotos = lignes.some((l) => l.photo);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [prochaineRefBase, setProchaineRefBase] = useState<number | null>(null);
  const sousPrixAchat = Number(prixVente) > 0 && Number(prixAchat) > 0 && Number(prixVente) < Number(prixAchat);
  const devise = useDevise();
  // Marge affichée en direct pendant la saisie (en % du prix de vente).
  const margeSaisie = (Number(prixVente) || 0) - (Number(prixAchat) || 0);
  const tauxMargeSaisie = Number(prixVente) > 0 ? Math.round((margeSaisie / Number(prixVente)) * 100) : 0;
  const valeurStockInitial = lignes.reduce(
    (t, l) => t + (Number(l.quantiteInitiale) || 0) * (Number(l.prixAchat) || 0),
    0,
  );
  const quantiteInitialeTotale = lignes.reduce((t, l) => t + (Number(l.quantiteInitiale) || 0), 0);
  // Une quantité initiale (en saisie ou dans la liste) attend un dépôt : le bandeau passe à l'orange.
  const quantiteSansDepot = !depotId && ((Number(quantiteInitiale) || 0) > 0 || quantiteInitialeTotale > 0);

  useEffect(() => {
    listerProduitsLocal(session.boutiqueId).then((p) => setNomsExistants(p.map((x) => x.nom)));
    prochaineReferenceProduit(session.boutiqueId).then((ref) => {
      const n = Number(ref.replace(/^REF-/, ""));
      setProchaineRefBase(Number.isFinite(n) ? n : null);
    });
  }, [session.boutiqueId]);

  function referenceApercu(index: number): string {
    if (prochaineRefBase === null) return "Auto";
    return `REF-${String(prochaineRefBase + index).padStart(6, "0")}`;
  }

  /** Vide le formulaire de gauche (après un ajout, une mise à jour ou une modification abandonnée). */
  function viderFormulaire() {
    setNom("");
    setCategorieId("");
    setUniteId("");
    setCodeBarres("");
    setPrixAchat("0");
    setPrixVente("0");
    setSeuilAlerte("0");
    setQuantiteInitiale("0");
    setAvecDetail(false);
    setDetailQuantite("");
    setDetailUniteId("");
    setDetailNom("");
    setDetailNomModifie(false);
    setDetailPrix("0");
    setDetailPrixModifie(false);
    setPhoto(null);
    setLigneEnModificationId(null);
  }

  /** ✏️ : recharge une ligne de la liste dans le formulaire, pour la corriger. */
  function modifierLigne(ligne: LigneProduitGroupe) {
    setErreur(null);
    setNom(ligne.nom);
    setCategorieId(ligne.categorieId);
    setUniteId(ligne.uniteId);
    setCodeBarres(ligne.codeBarres);
    setPrixAchat(ligne.prixAchat);
    setPrixVente(ligne.prixVente);
    setSeuilAlerte(ligne.seuilAlerte);
    setQuantiteInitiale(ligne.quantiteInitiale);
    setAvecDetail(!!ligne.detail);
    setDetailQuantite(ligne.detail ? String(ligne.detail.quantite) : "");
    setDetailUniteId(ligne.detail?.uniteId ?? "");
    // Nom et prix du détail tels qu'ils avaient été validés (pas recalculés).
    setDetailNom(ligne.detail?.nom ?? "");
    setDetailNomModifie(!!ligne.detail);
    setDetailPrix(ligne.detail ? String(ligne.detail.prixVente) : "0");
    setDetailPrixModifie(!!ligne.detail);
    setPhoto(ligne.photo);
    setLigneEnModificationId(ligne.id);
  }

  /** Ajoute l'article saisi à la liste, ou met à jour la ligne en modification (à sa place). Renvoie la nouvelle liste. */
  function ajouterProduit(): LigneProduitGroupe[] | null {
    if (!nom.trim()) return null;
    const cle = cleNomArticle(nom);
    const autresLignes = lignes.filter((l) => l.id !== ligneEnModificationId);
    const nomPris = [...nomsExistants, ...autresLignes.map((l) => l.nom)].find((n) => cleNomArticle(n) === cle);
    if (nomPris) {
      setErreur(`Un article nommé « ${nomPris} » existe déjà${nomsExistants.includes(nomPris) ? "" : " dans la liste"}.`);
      return null;
    }
    const code = codeBarres.trim();
    const codePris = code ? autresLignes.find((l) => l.codeBarres.trim() === code) : undefined;
    if (codePris) {
      setErreur(`Le code-barres ${code} est déjà utilisé par « ${codePris.nom} » dans la liste.`);
      return null;
    }
    setErreur(null);
    const ligne: LigneProduitGroupe = {
      id: ligneEnModificationId ?? crypto.randomUUID(),
      nom: nom.trim(),
      categorieId,
      categorieNom: categories.find((c) => c.id === categorieId)?.nom ?? "",
      uniteId,
      uniteNom: unites.find((u) => u.id === uniteId)?.nom ?? "",
      codeBarres,
      prixAchat,
      prixVente,
      seuilAlerte,
      quantiteInitiale,
      detail:
        avecDetail && Number(detailQuantite) > 1
          ? {
              quantite: Number(detailQuantite),
              uniteId: detailUniteId,
              uniteNom: uniteDetailNom,
              nom: (detailNom || nomDetailPropose).trim(),
              prixVente: Number(detailPrix) || 0,
            }
          : null,
      photo,
    };
    const nouvelleListe = ligneEnModificationId
      ? lignes.map((l) => (l.id === ligneEnModificationId ? ligne : l))
      : [...lignes, ligne];
    setLignes(nouvelleListe);
    viderFormulaire();
    return nouvelleListe;
  }

  function surEntree(evenement: React.KeyboardEvent) {
    if (evenement.key === "Enter") {
      evenement.preventDefault();
      ajouterProduit();
    }
  }

  function retirerLigne(id: string) {
    setLignes((actuel) => actuel.filter((l) => l.id !== id));
    if (id === ligneEnModificationId) viderFormulaire();
  }

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    // Article rempli mais pas encore dans la liste : on demande avant de l'oublier.
    if (nom.trim()) {
      setFenetreEnCours(true);
      return;
    }
    await verifierEtEnregistrer(lignes);
  }

  async function choisirArticleEnCours(ajouter: boolean) {
    setFenetreEnCours(false);
    const liste = ajouter ? ajouterProduit() : null;
    // Ajout refusé (nom ou code-barres en double) : l'erreur est affichée, on n'enregistre pas.
    if (ajouter && !liste) return;
    if (!ajouter) viderFormulaire();
    await verifierEtEnregistrer(liste ?? lignes);
  }

  async function verifierEtEnregistrer(liste: LigneProduitGroupe[]) {
    if (liste.length === 0) {
      setErreur("Ajoutez au moins un article à la liste.");
      return;
    }
    if (!depotId && liste.some((l) => (Number(l.quantiteInitiale) || 0) > 0)) {
      setDepotFenetre(depots[0]?.id ?? "");
      setErreurDepot(null);
      setFenetreDepot(true);
      return;
    }
    await enregistrer(depotId, liste);
  }

  function validerDepot() {
    if (!depotFenetre) {
      setErreurDepot("Choisissez un dépôt.");
      return;
    }
    setDepotId(depotFenetre);
    setFenetreDepot(false);
    enregistrer(depotFenetre, lignes);
  }

  async function enregistrer(depot: string, liste: LigneProduitGroupe[]) {
    setErreur(null);
    setEnCours(true);
    try {
      for (const ligne of liste) {
        let cree;
        try {
          cree = await creerProduit({
            boutiqueId: session.boutiqueId,
            nom: ligne.nom,
            categorieId: ligne.categorieId || null,
            uniteId: ligne.uniteId || null,
            reference: "",
            codeBarres: ligne.codeBarres,
            prixAchat: Number(ligne.prixAchat) || 0,
            prixVente: Number(ligne.prixVente) || 0,
            seuilAlerte: Number(ligne.seuilAlerte) || 0,
          });
        } catch (e) {
          setErreur(`"${ligne.nom}" : ${e instanceof ErreurProduit ? e.message : "erreur inattendue."}`);
          return;
        }
        // Créé : retiré de la liste, pour ne pas le recréer si la suite échoue et qu'on réessaie.
        setLignes((actuel) => actuel.filter((l) => l.id !== ligne.id));
        if (ligne.photo) {
          try {
            await definirPhotoProduit(cree.id, ligne.photo);
          } catch (e) {
            setErreur(`"${ligne.nom}" créé, mais sa photo a échoué : ${e instanceof Error ? e.message : "erreur inattendue."}`);
            return;
          }
        }
        if (ligne.detail) {
          try {
            await creerArticleDeDetail({
              varianteGrosId: cree.varianteId,
              nom: ligne.detail.nom,
              prixVente: ligne.detail.prixVente,
              quantite: ligne.detail.quantite,
              uniteId: ligne.detail.uniteId || null,
            });
          } catch (e) {
            setErreur(`"${ligne.nom}" créé, mais son article de détail a échoué : ${e instanceof Error ? e.message : "erreur inattendue."}`);
            return;
          }
        }
        const quantiteNombre = Number(ligne.quantiteInitiale) || 0;
        if (depot && quantiteNombre > 0) {
          try {
            await creerMouvementManuel({
              varianteId: cree.varianteId,
              depotId: depot,
              type: "entree",
              quantite: quantiteNombre,
              motif: "Stock initial",
              utilisateurId: session.utilisateurId,
              referenceType: "catalogue.Variante",
              referenceId: cree.varianteId,
            });
          } catch (e) {
            setErreur(`"${ligne.nom}" créé, mais le stock initial a échoué : ${e instanceof ErreurStock ? e.message : "erreur inattendue."}`);
            return;
          }
        }
      }
      onCree();
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="formulaire-produits-groupe">
      <div className="modale-entete entete-fixe">
        <h3>Nouvel article</h3>
        <div className="actions-formulaire">
          <button className="bouton-enregistrer" type="submit" disabled={enCours || (lignes.length === 0 && !nom.trim())}>
            {enCours ? "Enregistrement…" : `Enregistrer la liste (${lignes.length})`}
          </button>
          <button type="button" className="lien bouton-retour" onClick={onAnnuler}>
            ← Retour
          </button>
        </div>
      </div>
      {erreur && <div className="message-erreur">{erreur}</div>}

      <div className="colonnes-produits-groupe">
        <div className="colonne-ajout-produit">

          <div className="grille-champs ajout-produit-groupe">
            <label>
              Désignation
              <span className="champ-avec-photo">
                <input value={nom} onChange={(e) => setNom(e.target.value)} onKeyDown={surEntree} autoFocus />
                <ChoixPhoto
                  photo={photo?.vignette ?? ""}
                  taille="petite"
                  libelle="Photo de l'article"
                  onChoisie={setPhoto}
                  onRetiree={() => setPhoto(null)}
                />
              </span>
            </label>
            <label>
              Catégorie
              <select value={categorieId} onChange={(e) => setCategorieId(e.target.value)} onKeyDown={surEntree}>
                <option value=""></option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Unité
              <select value={uniteId} onChange={(e) => setUniteId(e.target.value)} onKeyDown={surEntree}>
                <option value=""></option>
                {unites.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nom}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Code-barres
              <input value={codeBarres} onChange={(e) => setCodeBarres(e.target.value)} onKeyDown={surEntree} />
            </label>
            <label>
              Prix d'achat
              <ChampMontant value={prixAchat} disabled={!peutModifierPrix} onChange={setPrixAchat} onKeyDown={surEntree} />
            </label>
            <label>
              <span className="nowrap">
                Prix de vente{" "}
                {Number(prixVente) > 0 && (
                  <span className={`sous-info${margeSaisie < 0 ? " texte-erreur" : ""}`}>
                    · marge {formaterMontant(margeSaisie)} ({tauxMargeSaisie} %){" "}
                  </span>
                )}
                {sousPrixAchat && (
                  <span className="badge-rupture" title="Le prix de vente est inférieur au prix d'achat">
                    <Icone nom="attention" />
                  </span>
                )}
              </span>
              <ChampMontant
                className={sousPrixAchat ? "champ-invalide" : undefined}
                value={prixVente}
                disabled={!peutModifierPrix}
                onChange={setPrixVente}
                onKeyDown={surEntree}
              />
            </label>
            <label>
              Seuil d'alerte
              <input
                type="number"
                min={0}
                step="any"
                value={seuilAlerte}
                onChange={(e) => setSeuilAlerte(e.target.value)}
                onKeyDown={surEntree}
              />
            </label>
            <button
              type="button"
              className={`bouton-detail-groupe${avecDetail ? " actif" : ""}`}
              title="Cet article se vend aussi au détail (carton ouvert, sac vendu au kilo…)"
              onClick={() => {
                setErreurDetail(null);
                setFenetreDetail(true);
              }}
            >
              {avecDetail
                ? <><Icone nom="couper" /> {`1 = ${detailQuantite} ${uniteDetailNom.toLowerCase() || "unité(s)"} · ${formaterMontant(Number(detailPrix) || 0)} `}</>
                : <><Icone nom="couper" /> Vente au détail…</>}
            </button>
            {fenetreDetail && (
              <div className="fond-modale" onClick={() => setFenetreDetail(false)}>
                <div
                  className="modale-confirmation modale-confirmation-large"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      validerDetail();
                    }
                  }}
                >
                  <h3>Vente au détail{nom.trim() ? ` — ${nom.trim()}` : ""}</h3>
                  <p className="note-aide">
                    Vous ouvrez le {nomGros} pour vendre ce qu'il contient à l'unité (paquet, bouteille, kilo…). L'article au détail
                    est créé et relié automatiquement : le stock passe de l'un à l'autre quand vous déballez.
                  </p>

                  <div className="section-detail-groupe">
                    <div className="titre-section-detail">1. Que contient 1 {nomGros} ?</div>
                    <div className="champs-detail-groupe">
                      <label>
                        Nombre d'unités dans 1 {nomGros}
                        <input
                          type="number"
                          min={2}
                          step={1}
                          placeholder="ex. 24"
                          value={detailQuantite}
                          onChange={(e) => setDetailQuantite(e.target.value)}
                          autoFocus
                        />
                      </label>
                      <label>
                        Unité vendue au détail
                        <select value={detailUniteId} onChange={(e) => setDetailUniteId(e.target.value)}>
                          <option value="">(aucune)</option>
                          {unites.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.nom}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="phrase-detail-groupe">
                      1 {nomGros} = <strong>{Number(detailQuantite) > 1 ? detailQuantite : "…"}</strong> {nomUniteDetail}
                    </div>
                  </div>

                  <div className="section-detail-groupe">
                    <div className="titre-section-detail">2. L'article vendu au détail</div>
                    <div className="champs-detail-groupe">
                      <label>
                        Nom affiché en caisse
                        <input
                          value={detailNom || nomDetailPropose}
                          onChange={(e) => {
                            setDetailNom(e.target.value);
                            setDetailNomModifie(true);
                          }}
                        />
                      </label>
                      <label>
                        <span className="nowrap">
                          Prix de vente d'1 {nomUniteDetailSingulier}
                          {!detailPrixModifie && Number(detailPrix) > 0 && <span className="sous-info"> · proposé</span>}
                        </span>
                        <ChampMontant
                          value={detailPrix}
                          disabled={!peutModifierPrix}
                          onChange={(v) => {
                            setDetailPrix(v);
                            setDetailPrixModifie(true);
                          }}
                        />
                      </label>
                    </div>
                    {!detailPrixModifie && Number(detailPrix) > 0 && (
                      <p className="note-aide">
                        Proposé : prix du {nomGros} ({formaterMontant(Number(prixVente) || 0)}) ÷ {detailQuantite}, arrondi au-dessus.
                        Vous pouvez le changer.
                      </p>
                    )}
                  </div>

                  <div className="section-detail-groupe calcul-detail-groupe">
                    <div className="titre-section-detail">3. Ce que ça donne</div>
                    {Number(detailQuantite) > 1 ? (
                      <dl className="lignes-calcul-detail">
                        <dt>Coût d'1 {nomUniteDetailSingulier}</dt>
                        <dd>
                          {Number(prixAchat) > 0
                            ? `${formaterMontant(coutUniteDetail)} (achat ${formaterMontant(Number(prixAchat))} ÷ ${detailQuantite})`
                            : "— (prix d'achat non saisi)"}
                        </dd>
                        <dt>Marge sur 1 {nomUniteDetailSingulier}</dt>
                        <dd className={Number(prixAchat) > 0 && margeUniteDetail < 0 ? "texte-erreur" : undefined}>
                          {Number(prixAchat) > 0 && Number(detailPrix) > 0 ? formaterMontant(margeUniteDetail) : "—"}
                        </dd>
                        <dt>1 {nomGros} vendu au détail</dt>
                        <dd>
                          {Number(detailPrix) > 0 ? (
                            <>
                              {detailQuantite} × {formaterMontant(Number(detailPrix))} = <strong>{formaterMontant(totalAuDetail)}</strong>
                              {Number(prixVente) > 0 && (
                                <span className={ecartDetailGros < 0 ? "texte-erreur" : "texte-succes-detail"}>
                                  {" "}
                                  {ecartDetailGros === 0
                                    ? `(autant que le ${nomGros} entier)`
                                    : `(${ecartDetailGros > 0 ? "+" : "−"}${formaterMontant(Math.abs(ecartDetailGros))} par rapport au ${nomGros} vendu ${formaterMontant(Number(prixVente))})`}
                                </span>
                              )}
                            </>
                          ) : (
                            "—"
                          )}
                        </dd>
                      </dl>
                    ) : (
                      <p className="note-aide">Indiquez le nombre d'unités pour voir le coût, la marge et le total au détail.</p>
                    )}
                  </div>
                  {erreurDetail && <div className="message-erreur">{erreurDetail}</div>}
                  <div className="actions-formulaire">
                    {avecDetail && (
                      <button
                        type="button"
                        className="lien lien-danger"
                        onClick={() => {
                          setAvecDetail(false);
                          setFenetreDetail(false);
                        }}
                      >
                        Retirer
                      </button>
                    )}
                    <button type="button" className="lien" onClick={() => setFenetreDetail(false)}>
                      Annuler
                    </button>
                    <button type="button" className="bouton-valider" onClick={validerDetail}>
                      Valider
                    </button>
                  </div>
                </div>
              </div>
            )}
            <label>
              Qté initiale
              <input
                type="number"
                min={0}
                step="any"
                value={quantiteInitiale}
                onChange={(e) => setQuantiteInitiale(e.target.value)}
                onKeyDown={surEntree}
              />
            </label>
            {/* Dépôt du stock initial : bordure bleue, orange si une quantité attend un dépôt. */}
            <label
              className={`champ-depot-initial${quantiteSansDepot ? " champ-depot-initial--alerte" : ""}`}
              title={quantiteSansDepot ? "Une quantité initiale est saisie : choisissez le dépôt où la mettre." : undefined}
            >
              {quantiteSansDepot && <><Icone nom="attention" />{" "}</>}Dépôt (stock initial)
              <select value={depotId} onChange={(e) => setDepotId(e.target.value)}>
                <option value="">Aucun</option>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
              </select>
            </label>
            <div className="actions-ajout-produit-groupe">
              <button type="button" className="bouton-ajouter-produit-groupe" onClick={() => ajouterProduit()}>
                {ligneEnModificationId ? "✓ Mettre à jour la ligne" : "+ Ajouter à la liste"}
              </button>
              {ligneEnModificationId && (
                <button type="button" className="bouton-annuler-modification-groupe" onClick={viderFormulaire}>
                  <Icone nom="fermer" /> Annuler la modification
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="colonne-liste-produits">
          <div className="zone-tableau-scroll tableau-produits-groupe-scroll">
            <table className="tableau-catalogue carte-mobile">
              <thead>
                <tr>
                  <th className="colonne-numero-groupe">N°</th>
                  {listeGroupeAvecPhotos && <th className="colonne-photo">Photo</th>}
                  <th>Référence</th>
                  <th className="col-designation-groupe">Désignation</th>
                  <th>Catégorie</th>
                  <th>Unité</th>
                  <th>Code-barres</th>
                  <th>Prix d'achat</th>
                  <th>Prix de vente</th>
                  <th>Seuil</th>
                  <th>Qté initiale</th>
                  <th className="colonne-numero-groupe" />
                </tr>
              </thead>
              <tbody>
                {lignes.map((l, index) => (
                  <tr
                    key={l.id}
                    className={`ligne-groupe-cliquable${l.id === ligneEnModificationId ? " ligne-groupe-en-modification" : ""}`}
                    onClick={() => modifierLigne(l)}
                    title="Cliquer pour modifier"
                  >
                    <td data-label="N°" className="colonne-numero-groupe">{index + 1}</td>
                    {listeGroupeAvecPhotos && (
                      <td data-label="Photo" className="colonne-photo">
                        <CellulePhoto
                          vignette={l.photo?.vignette ?? ""}
                          titre={l.nom}
                          chargerGrande={() => l.photo?.photoGrande ?? ""}
                          onAjouter={(photo) => {
                          setLignes((actuel) => actuel.map((x) => (x.id === l.id ? { ...x, photo } : x)));
                          // Ligne en cours de correction : le formulaire garde la même photo.
                          if (l.id === ligneEnModificationId) setPhoto(photo);
                        }}
                        />
                      </td>
                    )}
                    <td data-label="Référence" className="reference-auto">{referenceApercu(index)}</td>
                    <td data-label="Désignation" className="col-designation-groupe">
                      {l.nom}
                      {l.detail && (
                        <span className="pastille-detail" title={`Article au détail créé avec : ${l.detail.nom}`}>
                          Détail : 1 = {l.detail.quantite} {l.detail.uniteNom.toLowerCase() || "unité(s)"} ·{" "}
                          {formaterMontant(l.detail.prixVente)}
                        </span>
                      )}
                    </td>
                    <td data-label="Catégorie">{l.categorieNom}</td>
                    <td data-label="Unité">{l.uniteNom}</td>
                    <td data-label="Code-barres">{l.codeBarres || ""}</td>
                    <td data-label="Prix d'achat">{formaterMontant(l.prixAchat)}</td>
                    <td data-label="Prix de vente">{formaterMontant(l.prixVente)}</td>
                    <td data-label="Seuil">{l.seuilAlerte}</td>
                    <td data-label="Qté initiale">{l.quantiteInitiale}</td>
                    <td className="colonne-numero-groupe">
                      <button
                        type="button"
                        className="bouton-modifier-ligne-groupe"
                        title="Modifier cet article"
                        onClick={(e) => {
                          e.stopPropagation();
                          modifierLigne(l);
                        }}
                      >
                        <Icone nom="modifier" />
                      </button>
                      <button
                        type="button"
                        className="bouton-retirer-ligne-groupe"
                        title="Retirer de la liste"
                        onClick={(e) => {
                          e.stopPropagation();
                          retirerLigne(l.id);
                        }}
                      >
                        <Icone nom="fermer" />
                      </button>
                    </td>
                  </tr>
                ))}
                {/* Lignes vides pour que le tableau soit déjà tracé (grille visible,
                    au moins 10 lignes) avant même le premier article ajouté. */}
                {Array.from({ length: Math.max(0, 10 - lignes.length) }).map((_, i) => (
                  <tr key={`vide-${i}`} className="ligne-groupe-vide">
                    <td className="colonne-numero-groupe">&nbsp;</td>
                    {listeGroupeAvecPhotos && <td className="colonne-photo">&nbsp;</td>}
                    <td>&nbsp;</td>
                    <td className="col-designation-groupe">&nbsp;</td>
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                    <td className="colonne-numero-groupe">&nbsp;</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lignes.length > 0 && (
            <div className="totaux">
              <div>
                {lignes.length} article{lignes.length > 1 ? "s" : ""} · {formaterMontant(quantiteInitialeTotale)} unité(s) en
                stock initial
              </div>
              <div className="total-net">
                Valeur du stock initial : {formaterMontant(valeurStockInitial)} {devise}
              </div>
            </div>
          )}
        </div>
      </div>
      {fenetreEnCours && (
        <div className="fond-modale" onClick={() => setFenetreEnCours(false)}>
          <div className="modale-confirmation" onClick={(e) => e.stopPropagation()}>
            <h3>{ligneEnModificationId ? "Modification pas encore appliquée" : "Article pas encore dans la liste"}</h3>
            <p>
              {ligneEnModificationId ? (
                <>
                  La modification de « <strong>{nom.trim()}</strong> » n'a pas été appliquée à la liste. L'appliquer avant
                  d'enregistrer ?
                </>
              ) : (
                <>
                  « <strong>{nom.trim()}</strong> » est en cours de saisie mais n'a pas été ajouté à la liste. L'ajouter
                  avant d'enregistrer ?
                </>
              )}
            </p>
            <div className="actions-formulaire">
              <button type="button" className="lien" onClick={() => setFenetreEnCours(false)}>
                Annuler
              </button>
              {lignes.length > 0 && (
                <button type="button" className="lien" onClick={() => choisirArticleEnCours(false)}>
                  {ligneEnModificationId ? "Enregistrer sans la modification" : "Enregistrer sans lui"}
                </button>
              )}
              <button type="button" className="bouton-valider" onClick={() => choisirArticleEnCours(true)} autoFocus>
                {ligneEnModificationId ? "Appliquer et enregistrer" : "Ajouter et enregistrer"}
              </button>
            </div>
          </div>
        </div>
      )}
      {fenetreDepot && (
        <div className="fond-modale" onClick={() => setFenetreDepot(false)}>
          <div
            className="modale-confirmation"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                validerDepot();
              }
            }}
          >
            <h3>Dépôt du stock initial</h3>
            <p className="note-aide">
              Des articles de la liste ont une quantité initiale. Choisissez le dépôt où les mettre en stock.
            </p>
            <label>
              Dépôt
              <select value={depotFenetre} onChange={(e) => setDepotFenetre(e.target.value)} autoFocus>
                <option value=""></option>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
              </select>
            </label>
            {erreurDepot && <div className="message-erreur">{erreurDepot}</div>}
            <div className="actions-formulaire">
              <button type="button" className="lien" onClick={() => setFenetreDepot(false)}>
                Annuler
              </button>
              <button type="button" className="bouton-valider" onClick={validerDepot}>
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

type ColonneTriProduit = "nom" | "prixVente" | "enStock";

/**
 * Ronds défilants du fond (même patron que Accueil.tsx) : tailles/vitesses/
 * délais variés, trajectoire propre à chacun (départ → arrivée en vw/vh),
 * couleur --cercle-N (index.css — cycle des teintes sémantiques par défaut,
 * réassorti à l'identité propre de certains thèmes comme Orange).
 */
const CERCLES_FOND = [
  { taille: 90, couleur: "var(--cercle-1)", duree: 26, delai: -4, depart: ["-15vw", "10vh"], arrivee: ["115vw", "60vh"] },
  { taille: 60, couleur: "var(--cercle-2)", duree: 22, delai: -15, depart: ["115vw", "70vh"], arrivee: ["-15vw", "15vh"] },
  { taille: 120, couleur: "var(--cercle-3)", duree: 32, delai: -9, depart: ["20vw", "115vh"], arrivee: ["75vw", "-20vh"] },
  { taille: 50, couleur: "var(--cercle-4)", duree: 24, delai: -2, depart: ["70vw", "-15vh"], arrivee: ["15vw", "115vh"] },
  { taille: 75, couleur: "var(--cercle-5)", duree: 28, delai: -20, depart: ["-15vw", "90vh"], arrivee: ["110vw", "20vh"] },
  { taille: 100, couleur: "var(--cercle-6)", duree: 30, delai: -12, depart: ["110vw", "25vh"], arrivee: ["-15vw", "85vh"] },
  { taille: 40, couleur: "var(--cercle-1)", duree: 20, delai: -7, depart: ["40vw", "-15vh"], arrivee: ["85vw", "115vh"] },
  { taille: 65, couleur: "var(--cercle-3)", duree: 25, delai: -16, depart: ["105vw", "45vh"], arrivee: ["-10vw", "55vh"] },
  { taille: 85, couleur: "var(--cercle-4)", duree: 34, delai: -5, depart: ["85vw", "110vh"], arrivee: ["10vw", "-15vh"] },
  { taille: 55, couleur: "var(--cercle-6)", duree: 23, delai: -10, depart: ["-10vw", "35vh"], arrivee: ["105vw", "90vh"] },
] as const;

const SECTIONS = [
  { cle: "produits", label: "Articles", icone: "articles" },
  { cle: "categories", label: "Catégories", icone: "dossier" },
] as const;

type Section = (typeof SECTIONS)[number]["cle"];

function EnteteModale({ titre, onFermer }: { titre: string; onFermer: () => void }) {
  return (
    <div className="modale-entete">
      <h3>{titre}</h3>
      <button type="button" className="lien bouton-retour" onClick={onFermer}>
        ← Retour
      </button>
    </div>
  );
}

function OngletProduits({ session }: { session: Session }) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const peutVoirCout = !!session.permissions.voir_benefices_achat;

  const [vue, setVue] = useState<"liste" | "nouveau">("liste");
  const [produits, setProduits] = useState<ProduitResume[]>([]);
  const [categories, setCategories] = useState<ReferenceNommee[]>([]);
  const [unites, setUnites] = useState<UniteResume[]>([]);
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [terme, setTerme] = useState("");
  const [produitSelectionneId, setProduitSelectionneId] = useState<string | null>(null);
  const [tri, setTri] = useState<{ colonne: ColonneTriProduit; direction: "asc" | "desc" }>({
    colonne: "nom",
    direction: "asc",
  });
  const [produitASupprimerId, setProduitASupprimerId] = useState<string | null>(null);

  /** Photo en grand d'un article de la liste (celle de l'article, sinon d'une variante). */
  async function grandePhotoArticle(id: string): Promise<string> {
    const detail = await obtenirProduit(id);
    return detail?.photoGrande || detail?.variantes.find((v) => v.photoGrande)?.photoGrande || "";
  }

  async function ajouterPhotoArticle(id: string, photo: PhotoArticle) {
    await definirPhotoProduit(id, photo);
    await rafraichirListe();
  }

  async function rafraichirListe() {
    setProduits(await listerProduitsLocal(session.boutiqueId));
  }

  useEffect(() => {
    rafraichirListe();
    listerCategories(session.boutiqueId).then(setCategories);
    listerUnites(session.boutiqueId).then(setUnites);
    // Pour tous : sert aussi au filtre « Dépôt » de la liste.
    listerDepots(session.boutiqueId).then(setDepots);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function basculerTri(colonne: ColonneTriProduit) {
    setTri((actuel) =>
      actuel.colonne === colonne ? { colonne, direction: actuel.direction === "asc" ? "desc" : "asc" } : { colonne, direction: "asc" },
    );
  }

  const termeNormalise = terme.trim().toLowerCase();
  const produitsFiltres = termeNormalise
    ? produits.filter((p) => p.nom.toLowerCase().includes(termeNormalise) || p.reference.toLowerCase().includes(termeNormalise))
    : produits;

  const devise = useDevise();
  const [categorieFiltre, setCategorieFiltre] = useState("");
  const [statutFiltre, setStatutFiltre] = useState<"tous" | "actifs" | "inactifs">("tous");
  // "" = tous les dépôts, AUCUN_DEPOT = jamais mis en stock, sinon l'id du dépôt.
  const [depotFiltre, setDepotFiltre] = useState("");
  const depotChoisi = depotFiltre && depotFiltre !== AUCUN_DEPOT ? depotFiltre : null;
  const nomDepotChoisi = depotChoisi ? (depots.find((d) => d.id === depotChoisi)?.nom ?? "") : "";
  /** Quantité et valeur affichées : celles du dépôt choisi, sinon tous dépôts confondus. */
  const quantite = (p: ProduitResume) => (depotChoisi ? (p.stocksParDepot[depotChoisi]?.quantite ?? 0) : p.quantiteStock);
  const valeur = (p: ProduitResume) => (depotChoisi ? (p.stocksParDepot[depotChoisi]?.valeur ?? 0) : p.valeurStock);
  const nomsCategories = [...new Set(produits.map((p) => p.categorieNom ?? "").filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "fr"),
  );
  const produitsVisibles = produitsFiltres.filter(
    (p) =>
      (!categorieFiltre || (p.categorieNom ?? "") === categorieFiltre) &&
      (statutFiltre === "tous" || (statutFiltre === "actifs") === !!p.actif) &&
      (!depotFiltre ||
        (depotFiltre === AUCUN_DEPOT
          ? Object.keys(p.stocksParDepot).length === 0
          : p.stocksParDepot[depotFiltre] !== undefined)),
  );
  const marge = (p: ProduitResume) => (p.prixVente ?? 0) - (p.prixAchat ?? 0);
  /** Marge en % du prix de vente (taux de marque). */
  const tauxMarge = (p: ProduitResume) => ((p.prixVente ?? 0) > 0 ? Math.round((marge(p) / (p.prixVente ?? 1)) * 100) : 0);
  const avecPrix = produitsVisibles.filter((p) => (p.prixVente ?? 0) > 0);
  const margeMoyenne = avecPrix.length > 0 ? Math.round(avecPrix.reduce((t, p) => t + tauxMarge(p), 0) / avecPrix.length) : 0;
  const valeurStock = produitsVisibles.reduce((t, p) => t + valeur(p), 0);
  const colonnesExport: ColonneExport[] = [
    { cle: "reference", libelle: "Référence" },
    { cle: "designation", libelle: "Désignation" },
    { cle: "categorie", libelle: "Catégorie" },
    ...(peutVoirCout ? [{ cle: "prixAchat", libelle: `Prix d'achat (${devise})` }] : []),
    { cle: "prixVente", libelle: `Prix de vente (${devise})` },
    ...(peutVoirCout ? [{ cle: "marge", libelle: `Marge (${devise})` }, { cle: "taux", libelle: "Marge (%)" }] : []),
    { cle: "stock", libelle: nomDepotChoisi ? `Quantité (${nomDepotChoisi})` : "Quantité" },
    { cle: "statut", libelle: "Statut" },
  ];
  const lignesExport = produitsVisibles.map((p) => ({
    reference: p.reference ?? "",
    designation: p.nom,
    categorie: p.categorieNom ?? "",
    prixAchat: p.prixAchat ?? 0,
    prixVente: p.prixVente ?? 0,
    marge: marge(p),
    taux: tauxMarge(p),
    stock: quantite(p),
    statut: p.actif ? "Actif" : "Inactif",
  }));

  // Au moins une photo dans la liste : chaque nom garde la place d'une vignette (alignement).
  const listeAvecPhotos = produitsVisibles.some((p) => p.vignette);
  const produitsTries = useMemo(() => {
    const copie = [...produitsVisibles];
    copie.sort((a, b) => {
      let comparaison = 0;
      if (tri.colonne === "nom") comparaison = a.nom.localeCompare(b.nom);
      else if (tri.colonne === "prixVente") comparaison = (a.prixVente ?? 0) - (b.prixVente ?? 0);
      else if (tri.colonne === "enStock") comparaison = quantite(a) - quantite(b);
      return tri.direction === "asc" ? comparaison : -comparaison;
    });
    return copie;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produitsVisibles, tri, depotChoisi]);

  function icone(colonne: ColonneTriProduit) {
    if (tri.colonne !== colonne) return null;
    return tri.direction === "asc" ? " ▲" : " ▼";
  }

  async function supprimer(id: string) {
    await supprimerProduit(id);
    setProduitASupprimerId(null);
    rafraichirListe();
  }

  async function basculerActif(p: ProduitResume) {
    await modifierProduit(p.id, { actif: !p.actif });
    rafraichirListe();
  }

  return (
    <>
      {vue === "nouveau" && (
        <div className="fond-modale" onClick={() => setVue("liste")}>
          <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
            <FormulaireProduitsGroupe
              session={session}
              categories={categories}
              unites={unites}
              depots={depots}
              onAnnuler={() => setVue("liste")}
              onCree={() => {
                setVue("liste");
                rafraichirListe();
              }}
            />
          </div>
        </div>
      )}
      {produitSelectionneId && (
        <DetailProduit
          produitId={produitSelectionneId}
          session={session}
          categories={categories}
          unites={unites}
          depots={depots}
          onFermer={() => {
            setProduitSelectionneId(null);
            rafraichirListe();
          }}
        />
      )}
      {produitASupprimerId && (
        <ModaleConfirmation
          titre="Supprimer cet article ?"
          description="Cette action est irréversible."
          labelConfirmer="Supprimer"
          dangereux
          onAnnuler={() => setProduitASupprimerId(null)}
          onConfirmer={() => supprimer(produitASupprimerId)}
        />
      )}
    <div className="liste-dettes-credits">
      <div className="ligne-tuiles-actions">
        <div className="tuiles-fiche">
          <div
            {...tuileFiltre(!terme && !categorieFiltre && statutFiltre === "tous" && !depotFiltre, () => {
              setTerme("");
              setCategorieFiltre("");
              setStatutFiltre("tous");
              setDepotFiltre("");
            })}
          >
            <span className="sous-info">Articles</span>
            <strong>{produitsVisibles.length}</strong>
          </div>
          {peutVoirCout && (
            <>
              <div className="tuile-fiche">
                <span className="sous-info">Valeur du stock (prix d'achat)</span>
                <strong className="nowrap">
                  {formaterMontant(valeurStock)} {devise}
                </strong>
              </div>
              <div className="tuile-fiche">
                <span className="sous-info">Marge moyenne</span>
                <strong>{margeMoyenne} %</strong>
              </div>
            </>
          )}
        </div>
        <span className="actions-ligne">
          <BoutonsExport titre="Catalogue des articles" colonnes={colonnesExport} lignes={lignesExport} compact />
          {peutGerer && (
            <button type="button" className="bouton-ajouter-variante" onClick={() => setVue("nouveau")}>
              + Nouvel article
            </button>
          )}
        </span>
      </div>
      <div className="barre-actions barre-actions-avec-onglets barre-filtres-historique">
        <input className="champ-recherche" placeholder="Rechercher un article…" value={terme} onChange={(e) => setTerme(e.target.value)} />
        <select value={categorieFiltre} onChange={(e) => setCategorieFiltre(e.target.value)}>
          <option value="">Toutes les catégories</option>
          {nomsCategories.map((nom) => (
            <option key={nom} value={nom}>
              {nom}
            </option>
          ))}
        </select>
        <select value={statutFiltre} onChange={(e) => setStatutFiltre(e.target.value as typeof statutFiltre)}>
          <option value="tous">Actifs et inactifs</option>
          <option value="actifs">Actifs</option>
          <option value="inactifs">Inactifs</option>
        </select>
        {depots.length > 0 && (
          <select value={depotFiltre} onChange={(e) => setDepotFiltre(e.target.value)} title="Articles présents dans ce dépôt">
            <option value="">Tous les dépôts</option>
            {depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nom}
              </option>
            ))}
            <option value={AUCUN_DEPOT}>Dans aucun dépôt</option>
          </select>
        )}
      </div>
      <div className="zone-tableau-scroll">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>N°</th>
              {listeAvecPhotos && <th className="colonne-photo">Photo</th>}
              <th>Référence</th>
              <th className="th-triable" onClick={() => basculerTri("nom")}>
                Désignation{icone("nom")}
              </th>
              <th>Catégorie</th>
              {peutVoirCout && <th>Prix d'achat</th>}
              <th className="th-triable" onClick={() => basculerTri("prixVente")}>
                Prix de vente{icone("prixVente")}
              </th>
              {peutVoirCout && <th>Marge</th>}
              <th className="th-triable" onClick={() => basculerTri("enStock")}>
                {nomDepotChoisi ? `Quantité (${nomDepotChoisi})` : "Quantité"}
                {icone("enStock")}
              </th>
              {peutGerer && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {produitsTries.map((p, index) => (
              <tr key={p.id} onClick={() => setProduitSelectionneId(p.id)}>
                <td data-label="N°">{index + 1}</td>
                {listeAvecPhotos && (
                  <td data-label="Photo" className="colonne-photo">
                    <CellulePhoto
                      vignette={p.vignette}
                      titre={p.nom}
                      chargerGrande={() => grandePhotoArticle(p.id)}
                      onAjouter={peutGerer ? (photo) => ajouterPhotoArticle(p.id, photo) : undefined}
                    />
                  </td>
                )}
                <td data-label="Référence">{p.reference || ""}</td>
                <td data-label="Désignation">
                  {p.nom}
                  {p.venteDetail && (
                    <span
                      className="pastille-detail"
                      title={
                        p.venteDetail.role === "gros"
                          ? `Se vend aussi au détail : 1 = ${p.venteDetail.quantite} « ${p.venteDetail.autreNom} »`
                          : `Article vendu à l'unité : détail de « ${p.venteDetail.autreNom} »`
                      }
                    >
                      {p.venteDetail.role === "gros" ? "au détail" : `↳ détail de « ${p.venteDetail.autreNom} »`}
                    </span>
                  )}
                </td>
                <td data-label="Catégorie">{p.categorieNom ?? ""}</td>
                {peutVoirCout && (
                  <td data-label="Prix d'achat" className="nowrap">
                    {p.prixAchat !== null ? `${formaterMontant(p.prixAchat)} ${devise}` : ""}
                  </td>
                )}
                <td data-label="Prix de vente" className="nowrap">
                  {p.prixVente !== null ? `${formaterMontant(p.prixVente)} ${devise}` : ""}
                </td>
                {peutVoirCout && (
                  <td data-label="Marge" className="nowrap">
                    {(p.prixVente ?? 0) > 0 ? (
                      <span className={marge(p) < 0 ? "texte-erreur" : undefined} title="En % du prix de vente">
                        {formaterMontant(marge(p))} <span className="sous-info">({tauxMarge(p)} %)</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                )}
                <td data-label="Stock" className="nowrap">
                  {/* Chiffre neutre : les ruptures et seuils se suivent dans la page Stock. */}
                  {formaterMontant(quantite(p))}
                </td>
                {peutGerer && (
                  <td data-label="Actions" onClick={(e) => e.stopPropagation()}>
                    <span className="actions-ligne">
                      <button type="button" className="lien-icone" title="Modifier" onClick={() => setProduitSelectionneId(p.id)}>
                        <Icone nom="modifier" />
                      </button>
                      <button
                        type="button"
                        className="lien-icone lien-icone-danger"
                        title="Supprimer"
                        onClick={() => setProduitASupprimerId(p.id)}
                      >
                        <Icone nom="supprimer" />
                      </button>
                      <button
                        type="button"
                        className={`bouton-statut-produit ${p.actif ? "actif" : "inactif"}`}
                        onClick={() => basculerActif(p)}
                      >
                        {p.actif ? "Actif" : "Inactif"}
                      </button>
                    </span>
                  </td>
                )}
              </tr>
            ))}
            {produitsTries.length === 0 && (
              <tr>
                <td colSpan={5 + (peutVoirCout ? 2 : 0) + (peutGerer ? 1 : 0)} className="liste-vide">
                  {produits.length === 0 ? "Aucun article." : "Aucun article pour ces filtres."}
                </td>
              </tr>
            )}
            {Array.from({ length: Math.max(0, 10 - Math.max(1, produitsTries.length)) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                <td>&nbsp;</td>
                {listeAvecPhotos && <td className="colonne-photo">&nbsp;</td>}
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                {peutVoirCout && <td>&nbsp;</td>}
                <td>&nbsp;</td>
                {peutVoirCout && <td>&nbsp;</td>}
                <td>&nbsp;</td>
                {peutGerer && <td>&nbsp;</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {produitsTries.length > 0 && (
        <div className="totaux">
          <div>
            {produitsTries.length} article{produitsTries.length > 1 ? "s" : ""}
          </div>
          {peutVoirCout && (
            <div className="total-net">
              Valeur du stock : {formaterMontant(valeurStock)} {devise}
            </div>
          )}
        </div>
      )}
    </div>
    </>
  );
}

/** Nom comparable pour la recherche : sans accents ni majuscules. */
function normaliserRecherche(texte: string): string {
  return texte
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function OngletCategories({ session }: { session: Session }) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const peutVoirCout = !!session.permissions.voir_benefices_achat;
  const devise = useDevise();
  const [articles, setArticles] = useState<ArticleCategorie[]>([]);
  const [tri, setTri] = useState<{ colonne: "nom" | "articles" | "valeur"; sens: 1 | -1 }>({ colonne: "nom", sens: 1 });
  const [sansCategorieOuverte, setSansCategorieOuverte] = useState(false);
  const [produitOuvertId, setProduitOuvertId] = useState<string | null>(null);
  const [unites, setUnites] = useState<UniteResume[]>([]);
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [categories, setCategories] = useState<CategorieDetail[]>([]);
  const [recherche, setRecherche] = useState("");
  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enEditionId, setEnEditionId] = useState<string | null>(null);
  const [nomEdition, setNomEdition] = useState("");
  const [aSupprimer, setASupprimer] = useState<CategorieDetail | null>(null);
  const [remplacementId, setRemplacementId] = useState("");
  const [categorieOuverte, setCategorieOuverte] = useState<CategorieDetail | null>(null);

  async function rafraichir() {
    setCategories(await listerCategoriesDetail(session.boutiqueId));
    setArticles(await listerArticlesBoutique(session.boutiqueId));
  }
  useEffect(() => {
    rafraichir();
    listerUnites(session.boutiqueId).then(setUnites);
    listerDepots(session.boutiqueId).then(setDepots);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Renvoie le message d'erreur, ou null si la catégorie a été créée.
  async function creerNouvelleCategorie(nom: string): Promise<string | null> {
    try {
      await creerCategorie(session.boutiqueId, nom);
    } catch (e) {
      return e instanceof ErreurProduit ? e.message : "Erreur inattendue.";
    }
    await rafraichir();
    return null;
  }

  function commencerEdition(c: CategorieDetail) {
    setEnEditionId(c.id);
    setNomEdition(c.nom);
    setErreur(null);
  }

  async function enregistrerEdition(id: string) {
    if (!nomEdition.trim()) return;
    try {
      await modifierCategorie(id, nomEdition.trim());
      setEnEditionId(null);
      setErreur(null);
      rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    }
  }

  async function supprimer() {
    if (!aSupprimer) return;
    try {
      await supprimerCategorie(aSupprimer.id, aSupprimer.nombreArticles > 0 ? remplacementId || null : undefined);
      setASupprimer(null);
      setErreur(null);
      rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    }
  }

  const cle = normaliserRecherche(recherche.trim());
  const somme = (valeurs: number[]) => valeurs.reduce((t, v) => t + v, 0);
  // Chiffres d'une catégorie (null = articles sans catégorie), toutes variantes et tous dépôts.
  function chiffres(categorieId: string | null) {
    const liste = articles.filter((a) => a.categorieId === categorieId);
    return {
      liste,
      produits: new Set(liste.map((a) => a.produitId)).size,
      quantite: somme(liste.map((a) => a.quantiteStock)),
      valeur: somme(liste.map((a) => a.quantiteStock * a.prixAchat)),
      ruptures: liste.filter((a) => a.quantiteStock <= a.seuilAlerte).length,
    };
  }
  const categoriesFiltrees = categories
    .filter((c) => !cle || normaliserRecherche(c.nom).includes(cle))
    .sort((a, b) => {
      if (tri.colonne === "articles") return (a.nombreArticles - b.nombreArticles) * tri.sens;
      if (tri.colonne === "valeur") return (chiffres(a.id).valeur - chiffres(b.id).valeur) * tri.sens;
      return a.nom.localeCompare(b.nom, "fr") * tri.sens;
    });
  const sansCategorie = chiffres(null);
  const afficherSansCategorie = sansCategorie.produits > 0 && (!cle || normaliserRecherche("sans categorie").includes(cle));
  const plusLourde = [...categories].sort((a, b) =>
    peutVoirCout ? chiffres(b.id).valeur - chiffres(a.id).valeur : b.nombreArticles - a.nombreArticles,
  )[0];
  const nombreColonnes = 5 + (peutVoirCout ? 1 : 0) + (peutGerer ? 1 : 0);
  function trierPar(colonne: "nom" | "articles" | "valeur") {
    setTri((t) => ({ colonne, sens: t.colonne === colonne ? (-t.sens as 1 | -1) : colonne === "nom" ? 1 : -1 }));
  }
  const fleche = (colonne: string) => (tri.colonne === colonne ? (tri.sens === 1 ? " ▲" : " ▼") : "");
  const cellulesChiffres = (id: string | null) => {
    const ch = chiffres(id);
    return (
      <>
        <td data-label="Stock">{formaterMontant(ch.quantite)}</td>
        {peutVoirCout && (
          <td data-label="Valeur" className="nowrap">
            {formaterMontant(ch.valeur)} {devise}
          </td>
        )}
        <td data-label="En rupture">{ch.ruptures > 0 ? <strong className="texte-erreur">{ch.ruptures}</strong> : "0"}</td>
      </>
    );
  };

  return (
    <div className="onglet-categories liste-dettes-credits">
      <div className="tuiles-fiche">
        <div className="tuile-fiche">
          <span className="sous-info">Catégories</span>
          <strong>{categories.length}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Articles rangés</span>
          <strong>{somme(categories.map((c) => c.nombreArticles))}</strong>
        </div>
        <div
          {...tuileFiltre(
            sansCategorieOuverte,
            () => setSansCategorieOuverte(!sansCategorieOuverte),
            sansCategorie.produits > 0 ? "tuile-fiche--attention" : "",
          )}
        >
          <span className="sous-info">Sans catégorie</span>
          <strong>{sansCategorie.produits}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">{peutVoirCout ? "Plus grosse valeur de stock" : "Plus d'articles"}</span>
          <strong>
            {!plusLourde
              ? "—"
              : peutVoirCout
                ? `${plusLourde.nom} (${formaterMontant(chiffres(plusLourde.id).valeur)} ${devise})`
                : `${plusLourde.nom} (${plusLourde.nombreArticles})`}
          </strong>
        </div>
      </div>
      <div className="barre-actions barre-actions-avec-onglets">
        <input
          type="search"
          className="champ-recherche-categories"
          placeholder="Rechercher une catégorie…"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />
        {peutGerer && (
          <button type="button" className="bouton-ajouter-variante" onClick={() => setAjoutOuvert(true)}>
            + Nouvelle catégorie
          </button>
        )}
      </div>
      {erreur && <div className="message-erreur">{erreur}</div>}
      <div className="zone-tableau-scroll">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>N°</th>
              <th className="th-triable" onClick={() => trierPar("nom")}>
                Catégorie{fleche("nom")}
              </th>
              <th className="th-triable" onClick={() => trierPar("articles")}>
                Articles{fleche("articles")}
              </th>
              <th>Stock</th>
              {peutVoirCout && (
                <th className="th-triable" onClick={() => trierPar("valeur")}>
                  Valeur{fleche("valeur")}
                </th>
              )}
              <th>En rupture</th>
              {peutGerer && <th className="colonne-actions-categorie">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {categoriesFiltrees.map((c, index) =>
              enEditionId === c.id ? (
                <tr key={c.id}>
                  <td data-label="N°">{index + 1}</td>
                  <td data-label="Catégorie">
                    <input
                      autoFocus
                      value={nomEdition}
                      onChange={(e) => setNomEdition(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") enregistrerEdition(c.id);
                        if (e.key === "Escape") setEnEditionId(null);
                      }}
                    />
                  </td>
                  <td data-label="Articles">{c.nombreArticles}</td>
                  {cellulesChiffres(c.id)}
                  <td data-label="Actions" className="colonne-actions-categorie">
                    <span className="actions-ligne">
                      <button type="button" onClick={() => setEnEditionId(null)}>
                        Annuler
                      </button>
                      <button type="button" className="bouton-primaire" onClick={() => enregistrerEdition(c.id)}>
                        Enregistrer
                      </button>
                    </span>
                  </td>
                </tr>
              ) : (
                <tr key={c.id} onClick={() => setCategorieOuverte(c)} title="Voir les articles de cette catégorie">
                  <td data-label="N°">{index + 1}</td>
                  <td data-label="Catégorie">{c.nom}</td>
                  <td data-label="Articles">{c.nombreArticles}</td>
                  {cellulesChiffres(c.id)}
                  {peutGerer && (
                    <td data-label="Actions" className="colonne-actions-categorie">
                      <span className="actions-ligne" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="lien-icone" title="Renommer" onClick={() => commencerEdition(c)}>
                          <Icone nom="modifier" />
                        </button>
                        <button
                          type="button"
                          className="lien-icone lien-icone-danger"
                          title="Supprimer"
                          onClick={() => {
                            setRemplacementId("");
                            setASupprimer(c);
                          }}
                        >
                          <Icone nom="supprimer" />
                        </button>
                      </span>
                    </td>
                  )}
                </tr>
              ),
            )}
            {afficherSansCategorie && (
              <tr className="ligne-sans-categorie" onClick={() => setSansCategorieOuverte(true)} title="Voir les articles sans catégorie">
                <td data-label="N°">—</td>
                <td data-label="Catégorie">
                  <em>Sans catégorie</em>
                </td>
                <td data-label="Articles">{sansCategorie.produits}</td>
                {cellulesChiffres(null)}
                {peutGerer && <td />}
              </tr>
            )}
            {categoriesFiltrees.length === 0 && !afficherSansCategorie && (
              <tr>
                <td colSpan={nombreColonnes} className="liste-vide">
                  {categories.length === 0 ? "Aucune catégorie." : "Aucune catégorie ne correspond à la recherche."}
                </td>
              </tr>
            )}
            {Array.from({ length: Math.max(0, 10 - Math.max(1, categoriesFiltrees.length + (afficherSansCategorie ? 1 : 0))) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                {Array.from({ length: nombreColonnes }).map((_, j) => (
                  <td key={j}>&nbsp;</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {categories.length > 0 && (
        <div className="totaux">
          <div>
            {categories.length} catégorie{categories.length > 1 ? "s" : ""} ·{" "}
            {somme(categories.map((c) => c.nombreArticles))} article(s) rangé(s)
          </div>
          {peutVoirCout && (
            <div className="total-net">
              Valeur du stock : {formaterMontant(somme(articles.map((a) => a.quantiteStock * a.prixAchat)))} {devise}
            </div>
          )}
        </div>
      )}
      {ajoutOuvert && (
        <ModaleNouvelleCategorie
          categories={categories}
          onCreer={creerNouvelleCategorie}
          onFermer={() => setAjoutOuvert(false)}
        />
      )}
      {aSupprimer && (
        <ModaleConfirmation
          titre={`Supprimer la catégorie « ${aSupprimer.nom} » ?`}
          description={
            aSupprimer.nombreArticles > 0
              ? `${aSupprimer.nombreArticles} article(s) sont rangés dans cette catégorie. Choisissez où les déplacer avant de la supprimer.`
              : "Cette catégorie ne contient aucun article."
          }
          labelConfirmer={aSupprimer.nombreArticles > 0 ? "Déplacer et supprimer" : "Supprimer"}
          dangereux
          onAnnuler={() => setASupprimer(null)}
          onConfirmer={supprimer}
        >
          {aSupprimer.nombreArticles > 0 && (
            <label className="champ-formulaire">
              Déplacer les articles vers
              <select value={remplacementId} onChange={(e) => setRemplacementId(e.target.value)}>
                <option value="">Sans catégorie</option>
                {categories
                  .filter((c) => c.id !== aSupprimer.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nom}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </ModaleConfirmation>
      )}
      {(categorieOuverte || sansCategorieOuverte) && (
        <ModaleArticlesCategorie
          titre={categorieOuverte ? `Catégorie « ${categorieOuverte.nom} »` : "Articles sans catégorie"}
          articles={chiffres(categorieOuverte ? categorieOuverte.id : null).liste}
          peutVoirCout={peutVoirCout}
          onOuvrirArticle={setProduitOuvertId}
          onFermer={() => {
            setCategorieOuverte(null);
            setSansCategorieOuverte(false);
          }}
        />
      )}
      {produitOuvertId && (
        <DetailProduit
          produitId={produitOuvertId}
          session={session}
          categories={categories}
          unites={unites}
          depots={depots}
          onFermer={() => {
            setProduitOuvertId(null);
            rafraichir();
          }}
        />
      )}
    </div>
  );
}

/** Petite modale « Nouvelle catégorie » : champ bien visible, catégories au nom
    proche affichées pendant la saisie (évite les doublons), « Ajouter et
    continuer » pour en créer plusieurs d'affilée. */
function ModaleNouvelleCategorie({
  categories,
  onCreer,
  onFermer,
}: {
  categories: CategorieDetail[];
  onCreer: (nom: string) => Promise<string | null>;
  onFermer: () => void;
}) {
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [ajoutees, setAjoutees] = useState<string[]>([]);
  const champ = useRef<HTMLInputElement>(null);

  const cle = normaliserRecherche(nom.trim());
  const doublon = cle ? categories.find((c) => normaliserRecherche(c.nom) === cle) : undefined;
  const proches =
    cle.length >= 2
      ? categories
          .filter((c) => c !== doublon)
          .filter((c) => {
            const n = normaliserRecherche(c.nom);
            return n.includes(cle) || (n.length >= 3 && cle.includes(n));
          })
          .slice(0, 5)
      : [];
  const bloque = !nom.trim() || !!doublon || enCours;

  async function valider(continuer: boolean) {
    if (bloque) return;
    setEnCours(true);
    const message = await onCreer(nom.trim());
    setEnCours(false);
    if (message) {
      setErreur(message);
      return;
    }
    if (!continuer) {
      onFermer();
      return;
    }
    setAjoutees((a) => [...a, nom.trim()]);
    setNom("");
    setErreur(null);
    champ.current?.focus();
  }

  return (
    <div className="fond-modale" onClick={onFermer}>
      <form
        className="modale-confirmation modale-nouvelle-categorie"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onFermer();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          valider(false);
        }}
      >
        <h3>Nouvelle catégorie</h3>
        <label className="champ-formulaire">
          Nom de la catégorie
          <input
            ref={champ}
            autoFocus
            placeholder="Ex. Boissons, Riz, Cosmétiques…"
            value={nom}
            onChange={(e) => {
              setNom(e.target.value);
              setErreur(null);
            }}
          />
        </label>
        {doublon && <div className="message-erreur">« {doublon.nom} » existe déjà.</div>}
        {!doublon && proches.length > 0 && (
          <div className="categories-proches">
            <span className="sous-info">Déjà existantes, au nom proche :</span>
            <ul>
              {proches.map((c) => (
                <li key={c.id}>
                  {c.nom} <span className="sous-info">({c.nombreArticles} article{c.nombreArticles > 1 ? "s" : ""})</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {erreur && <div className="message-erreur">{erreur}</div>}
        {ajoutees.length > 0 && (
          <p className="note-aide categories-ajoutees">✓ Ajoutée{ajoutees.length > 1 ? "s" : ""} : {ajoutees.join(", ")}</p>
        )}
        <div className="actions-formulaire">
          <button type="button" onClick={onFermer} disabled={enCours}>
            {ajoutees.length > 0 ? "Fermer" : "Annuler"}
          </button>
          <button type="button" onClick={() => valider(true)} disabled={bloque}>
            Ajouter et continuer
          </button>
          <button type="submit" disabled={bloque}>
            {enCours ? "…" : "Ajouter"}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Articles rangés dans une catégorie (prix de vente, stock tous dépôts). */
function ModaleArticlesCategorie({
  titre,
  articles,
  peutVoirCout,
  onOuvrirArticle,
  onFermer,
}: {
  titre: string;
  articles: ArticleCategorie[];
  peutVoirCout: boolean;
  onOuvrirArticle: (produitId: string) => void;
  onFermer: () => void;
}) {
  const devise = useDevise();
  const somme = (valeurs: number[]) => valeurs.reduce((t, v) => t + v, 0);
  const stockTotal = somme(articles.map((a) => a.quantiteStock));
  const valeur = somme(articles.map((a) => a.quantiteStock * a.prixAchat));
  const ruptures = articles.filter((a) => a.quantiteStock <= a.seuilAlerte).length;
  // Carte « En rupture ou stock bas » : seulement ces articles dans la liste.
  const [rupturesSeulement, setRupturesSeulement] = useState(false);
  const articlesAffiches = rupturesSeulement ? articles.filter((a) => a.quantiteStock <= a.seuilAlerte) : articles;
  const marge = (a: ArticleCategorie) => a.prixVente - a.prixAchat;
  const taux = (a: ArticleCategorie) => (a.prixVente > 0 ? Math.round((marge(a) / a.prixVente) * 100) : 0);
  const nombreColonnes = 5 + (peutVoirCout ? 2 : 0);

  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre={titre} onFermer={onFermer} />
        <div className="modale-corps">
          <div className="tuiles-fiche">
            <div className="tuile-fiche">
              <span className="sous-info">Articles</span>
              <strong>{new Set(articles.map((a) => a.produitId)).size}</strong>
            </div>
            <div className="tuile-fiche">
              <span className="sous-info">Stock total</span>
              <strong>{formaterMontant(stockTotal)}</strong>
            </div>
            {peutVoirCout && (
              <div className="tuile-fiche">
                <span className="sous-info">Valeur du stock</span>
                <strong className="nowrap">
                  {formaterMontant(valeur)} {devise}
                </strong>
              </div>
            )}
            <div {...tuileFiltre(rupturesSeulement, () => setRupturesSeulement(!rupturesSeulement), ruptures > 0 ? "tuile-fiche--alerte" : "")}>
              <span className="sous-info">En rupture ou stock bas</span>
              <strong>{ruptures}</strong>
            </div>
          </div>
          <div className="zone-tableau-scroll zone-commandes-fiche">
            <table className="tableau-catalogue carte-mobile">
              <thead>
                <tr>
                  <th>N°</th>
                  <th>Désignation</th>
                  <th>Référence</th>
                  {peutVoirCout && <th>Prix d'achat</th>}
                  <th>Prix de vente</th>
                  {peutVoirCout && <th>Marge</th>}
                  <th>Stock</th>
                </tr>
              </thead>
              <tbody>
                {articlesAffiches.map((a, index) => (
                  <tr key={a.varianteId} onClick={() => onOuvrirArticle(a.produitId)} title="Ouvrir la fiche de l'article">
                    <td data-label="N°">{index + 1}</td>
                    <td data-label="Désignation">{a.produitNom}</td>
                    <td data-label="Référence">{a.reference}</td>
                    {peutVoirCout && (
                      <td data-label="Prix d'achat" className="nowrap">
                        {formaterMontant(a.prixAchat)} {devise}
                      </td>
                    )}
                    <td data-label="Prix de vente" className="nowrap">
                      {formaterMontant(a.prixVente)} {devise}
                    </td>
                    {peutVoirCout && (
                      <td data-label="Marge" className="nowrap">
                        <span className={marge(a) < 0 ? "texte-erreur" : undefined}>
                          {formaterMontant(marge(a))} <span className="sous-info">({taux(a)} %)</span>
                        </span>
                      </td>
                    )}
                    <td data-label="Stock" className="nowrap">
                      {a.quantiteStock <= 0 ? (
                        <span className="badge-rupture">Rupture</span>
                      ) : (
                        <strong className={a.quantiteStock <= a.seuilAlerte ? "texte-erreur" : undefined}>
                          {formaterMontant(a.quantiteStock)}
                        </strong>
                      )}
                    </td>
                  </tr>
                ))}
                {articles.length === 0 && (
                  <tr>
                    <td colSpan={nombreColonnes} className="liste-vide">
                      Aucun article dans cette catégorie.
                    </td>
                  </tr>
                )}
                {Array.from({ length: Math.max(0, 10 - Math.max(1, articles.length)) }).map((_, i) => (
                  <tr key={`vide-${i}`} className="ligne-groupe-vide">
                    {Array.from({ length: nombreColonnes }).map((_, j) => (
                      <td key={j}>&nbsp;</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {articles.length > 0 && (
            <div className="totaux">
              <div>
                {articles.length} ligne{articles.length > 1 ? "s" : ""} · stock total {formaterMontant(stockTotal)}
              </div>
              {peutVoirCout && (
                <div className="total-net">
                  Valeur du stock : {formaterMontant(valeur)} {devise}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ModaleProduits({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Articles" onFermer={onFermer} />
        <div className="modale-corps">
          <OngletProduits session={session} />
        </div>
      </div>
    </div>
  );
}

function ModaleCategories({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Catégories" onFermer={onFermer} />
        <div className="modale-corps">
          <OngletCategories session={session} />
        </div>
      </div>
    </div>
  );
}

export default function Produits({ session }: { session: Session }) {
  const [sectionOuverte, setSectionOuverte] = useState<Section | null>(null);

  return (
    <div className="page-produits page-accueil">
      {CERCLES_FOND.map((c, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="cercle-fond"
          style={
            {
              width: c.taille,
              height: c.taille,
              background: c.couleur,
              animationDuration: `${c.duree}s`,
              animationDelay: `${c.delai}s`,
              "--depart-x": c.depart[0],
              "--depart-y": c.depart[1],
              "--arrivee-x": c.arrivee[0],
              "--arrivee-y": c.arrivee[1],
            } as CSSProperties
          }
        />
      ))}
      <div className="grille-documents-comptables">
        {SECTIONS.map((s) => (
          <button
            key={s.cle}
            type="button"
            className="carte-document-comptable"
            onClick={() => setSectionOuverte(s.cle)}
          >
            <span className="icone-document-comptable"><Icone nom={s.icone} /></span>
            {s.label}
          </button>
        ))}
      </div>
      {sectionOuverte === "produits" && (
        <ModaleProduits session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "categories" && (
        <ModaleCategories session={session} onFermer={() => setSectionOuverte(null)} />
      )}
    </div>
  );
}
