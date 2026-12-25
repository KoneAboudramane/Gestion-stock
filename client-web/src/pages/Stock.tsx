import { useEffect, useRef, useState } from "react";
import { ModaleDetaillerRegrouper, ModaleOuvrir, quantiteUnite } from "../components/VenteAuDetail";
import type { CSSProperties } from "react";

import type { Session } from "../api";
import ChampMontant from "../components/ChampMontant";
import ModaleConfirmation from "../components/ModaleConfirmation";
import { useDevise } from "../contexts/DeviseContext";
import { formaterMontant } from "../lib/formatage";
import { listerFournisseurs, rechercherVariantesAchat, type FournisseurResume, type VarianteAchat } from "../services/achats";
import { DetailCommande } from "./Achats";
import { DetailVente } from "./Ventes";
import ModaleTousLesArticles from "../components/ModaleTousLesArticles";
import { listerVariantesActives, type VarianteActive } from "../services/catalogue";
import {
  creerMouvementManuel,
  creerMouvementsGroupe,
  creerTransfertsGroupe,
  declarerPertesGroupe,
  ajouterLigneInventaire,
  annulerPerte,
  arreterDestockage,
  arreterOperationDestockage,
  creerEntreeProduction,
  declarerPerte,
  demarrerDestockage,
  demarrerOperationDestockage,
  demarrerInventaire,
  ErreurStock,
  listerDepotsDetail,
  listerDestockages,
  listerInventaires,
  listerMouvements,
  listerPertes,
  listerStock,
  listerTransferts,
  modifierDestockage,
  modifierLigneInventaire,
  obtenirInventaire,
  rechercherVariantesDestockage,
  transfererStock,
  trouverVarianteParCodeBarres,
  validerInventaire,
  type DepotResume,
  type DestockageResume,
  type InventaireDetail,
  type InventaireResume,
  type LigneAchatInitiale,
  type LigneInventaireDetail,
  type LigneStock,
  type MotifPerte,
  type MouvementResume,
  type PerteResume,
  type TransfertResume,
  type TypeMouvement,
  type VarianteDestockage,
} from "../services/stock";
import { useFabricationPropre } from "../hooks/useFabricationPropre";
import {
  libelleMotifPerte,
  libelleOrigineMouvement,
  libelleStatutDestockage,
  MOTIFS_PERTE,
  ORIGINES_MOUVEMENT,
  origineMouvement,
  type OrigineMouvement,
} from "../lib/libelles";
import { ModaleProduitsDormants } from "./Rapports";
import { reservations } from "../services/commandesClient";
import { ModaleEntreeStock } from "./EntreeStock";
import {
  listerRelevesDormants,
  sortiesDormance,
  type ReleveDormants,
  type SortieDormance,
} from "../services/rapports";
import { useNomsUtilisateurs } from "../hooks/useNomsUtilisateurs";
import FiltrePeriodeHistorique from "../components/FiltrePeriodeHistorique";
import BoutonsExport from "../components/BoutonsExport";
import type { ColonneExport } from "../lib/export";
import { bornesPeriode, dansPeriode, jourLocal, type PeriodeHistorique } from "../lib/periode";
import { tuileFiltre } from "../lib/tuileFiltre";
import Icone from "../components/Icone";

/**
 * Port de client-electron/src/pages/Stock.tsx : 4 sections (Stock/Mouvements/
 * Transferts/Inventaire), même patron boutons-cartes + modale que Achats.tsx.
 * Local d'abord (IndexedDB, voir services/stock.ts), comme le reste de
 * l'application.
 *
 * Sélection multiple des ruptures + "Commander la sélection" (2026-08-22,
 * parité Electron) : le bouton "Commander" appelle onCommander, fourni par
 * Shell.tsx, qui bascule vers l'entrée groupée ci-dessous (boutique sans
 * fournisseur) ou vers l'aperçu de commandes groupées d'Achats.tsx (boutique
 * avec fournisseur), pré-rempli avec les lignes choisies ici.
 */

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
  { cle: "stock", label: "Stock", icone: "stock" },
  { cle: "entree", label: "Entrée de stock", icone: "ajouter" },
  { cle: "mouvements", label: "Mouvements", icone: "mouvements" },
  { cle: "transferts", label: "Transferts", icone: "achats" },
  { cle: "pertes", label: "Pertes", icone: "supprimer" },
  { cle: "detailler", label: "Déballage / Remballage", icone: "deballer" },
  { cle: "dormants", label: "Produits dormants", icone: "dormant" },
  { cle: "destockage", label: "Déstockage", icone: "articles" },
  { cle: "historique", label: "Historique", icone: "historique" },
  { cle: "inventaire", label: "Inventaire", icone: "commande" },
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

function libelleTypeMouvement(type: TypeMouvement): string {
  if (type === "entree") return "Entrée";
  if (type === "sortie") return "Sortie";
  return "Ajustement";
}

function versLigneAchatInitiale(l: LigneStock): LigneAchatInitiale {
  return {
    varianteId: l.varianteId,
    produitNom: l.produitNom,
    prixAchat: l.prixAchat,
    prixVente: l.prixVente,
    depotId: l.depotId,
    depotNom: l.depotNom,
  };
}

// --- Onglet Stock (niveaux) ---

/** Carton : « (= 288 paquets) » ; paquet : « · 12 cartons à détailler ». */
function complementGrosDetail(l: LigneStock) {
  if (l.detailNom && l.quantiteDetail) {
    return (
      <span className="sous-info nowrap">
        {" "}
        (= {l.detailUnite ? quantiteUnite(l.quantite * l.quantiteDetail, l.detailUnite) : `${formaterMontant(l.quantite * l.quantiteDetail)} × ${l.detailNom}`})
      </span>
    );
  }
  if (l.grosNom && (l.grosStock ?? 0) > 0) {
    return (
      <span className="sous-info">
        {" "}
        · {l.grosUnite ? quantiteUnite(l.grosStock ?? 0, l.grosUnite) : `${formaterMontant(l.grosStock ?? 0)} × ${l.grosNom}`} à déballer
      </span>
    );
  }
  return null;
}

/** Rupture qui se règle en détaillant un carton plutôt qu'en commandant. */
function aDetailler(l: LigneStock): boolean {
  return !!l.enRupture && !!l.grosNom && (l.grosStock ?? 0) > 0;
}

function OngletStockNiveau({
  session,
  filtreRuptureInitial,
  onCommander,
}: {
  session: Session;
  filtreRuptureInitial?: boolean;
  onCommander?: (lignes: LigneAchatInitiale[]) => void;
}) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [depotId, setDepotId] = useState(peutGerer ? "" : (session.depotId ?? ""));
  const [terme, setTerme] = useState("");
  const [lignes, setLignes] = useState<LigneStock[]>([]);
  const [seulementRuptures, setSeulementRuptures] = useState(!!filtreRuptureInitial);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  // Ouvrir un carton (sac…) depuis sa ligne, ou depuis la ligne du paquet « À ouvrir ».
  const [ouverture, setOuverture] = useState<{ varianteGrosId: string; depotId: string; titre: string } | null>(null);
  const devise = useDevise();

  useEffect(() => {
    if (peutGerer) listerDepotsDetail(session.boutiqueId).then(setDepots);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peutGerer]);

  // Restant à livrer des commandes clients, par article et dépôt (« dont X réservés »).
  const [reserves, setReserves] = useState<Map<string, number>>(new Map());

  function rechargerLignes() {
    listerStock(session.boutiqueId, depotId || undefined).then(setLignes);
    reservations(session.boutiqueId, depotId || undefined).then((liste) =>
      setReserves(new Map(liste.map((r) => [`${r.varianteId}|${r.depotId}`, r.quantite]))),
    );
  }

  useEffect(() => {
    rechargerLignes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depotId]);

  const termeNormalise = terme.trim().toLowerCase();
  const lignesFiltrees = termeNormalise
    ? lignes.filter(
        (l) => l.produitNom.toLowerCase().includes(termeNormalise) || l.reference.toLowerCase().includes(termeNormalise),
      )
    : lignes;
  const lignesAffichees = seulementRuptures ? lignesFiltrees.filter((l) => l.enRupture) : lignesFiltrees;
  const rupturesAffichees = lignesAffichees.filter((l) => l.enRupture);
  const toutesSelectionnees = rupturesAffichees.length > 0 && rupturesAffichees.every((l) => selection.has(l.id));

  // Chiffres de ce qui est affiché (dépôt, recherche et filtre rupture compris).
  const somme = (valeurs: number[]) => valeurs.reduce((t, v) => t + v, 0);
  const valeurLigne = (l: LigneStock) => l.quantite * l.prixAchat;
  const quantiteTotale = somme(lignesAffichees.map((l) => l.quantite));
  const valeurTotale = somme(lignesAffichees.map(valeurLigne));
  // Rouge : rupture (sous le seuil) ; orange : bientôt (moins de 1,5 × le seuil).
  const classeQuantite = (l: LigneStock) =>
    l.enRupture ? "texte-erreur" : l.seuilAlerte > 0 && l.quantite <= l.seuilAlerte * 1.5 ? "texte-avertissement" : undefined;
  const colonnesExport: ColonneExport[] = [
    { cle: "reference", libelle: "Référence" },
    { cle: "designation", libelle: "Désignation" },
    { cle: "depot", libelle: "Dépôt" },
    { cle: "quantite", libelle: "Quantité" },
    { cle: "seuil", libelle: "Seuil" },
    { cle: "valeur", libelle: `Valeur (${devise})` },
    { cle: "statut", libelle: "Statut" },
  ];
  const lignesExport = lignesAffichees.map((l) => ({
    reference: l.reference || "",
    designation: l.produitNom,
    depot: l.depotNom,
    quantite: l.quantite,
    seuil: l.seuilAlerte,
    valeur: valeurLigne(l),
    statut: aDetailler(l) ? "À déballer" : l.enRupture ? "Rupture" : "",
  }));

  function basculerSelection(id: string) {
    setSelection((actuel) => {
      const suivant = new Set(actuel);
      if (suivant.has(id)) suivant.delete(id);
      else suivant.add(id);
      return suivant;
    });
  }

  function basculerToutSelectionner() {
    setSelection(toutesSelectionnees ? new Set() : new Set(rupturesAffichees.map((l) => l.id)));
  }

  function commanderLaSelection() {
    const lignesChoisies = rupturesAffichees.filter((l) => selection.has(l.id)).map(versLigneAchatInitiale);
    if (lignesChoisies.length > 0) onCommander?.(lignesChoisies);
  }

  return (
    <div className="liste-dettes-credits">
      <div className="tuiles-fiche">
        <div {...tuileFiltre(!seulementRuptures, () => setSeulementRuptures(false))}>
          <span className="sous-info">Articles</span>
          <strong>{lignesAffichees.length}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Quantité totale</span>
          <strong>{formaterMontant(quantiteTotale)}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Valeur du stock (prix d'achat)</span>
          <strong className="nowrap">
            {formaterMontant(valeurTotale)} {devise}
          </strong>
        </div>
        <div
          {...tuileFiltre(
            seulementRuptures,
            () => setSeulementRuptures(!seulementRuptures),
            rupturesAffichees.length > 0 ? "tuile-fiche--alerte" : "",
          )}
        >
          <span className="sous-info">En rupture</span>
          <strong>{rupturesAffichees.length}</strong>
        </div>
      </div>
      <div className="barre-actions">
        {peutGerer ? (
          <select value={depotId} onChange={(e) => setDepotId(e.target.value)}>
            <option value="">Tous les dépôts</option>
            {depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nom}
              </option>
            ))}
          </select>
        ) : (
          session.depotNom && <span className="depot-fixe">{session.depotNom}</span>
        )}
        <input
          className="champ-recherche champ-recherche-stock"
          placeholder="Rechercher un article…"
          value={terme}
          onChange={(e) => setTerme(e.target.value)}
        />
        <label className="case-a-cocher">
          <input
            type="checkbox"
            checked={seulementRuptures}
            onChange={(e) => setSeulementRuptures(e.target.checked)}
          />
          Seulement les ruptures
        </label>
        <BoutonsExport titre="Niveaux de stock" colonnes={colonnesExport} lignes={lignesExport} compact />
        {selection.size > 0 && (
          <span className="actions-ligne">
            <button type="button" className="bouton-primaire" onClick={commanderLaSelection}>
              Commander la sélection ({selection.size})
            </button>
          </span>
        )}
      </div>
      <div className="zone-tableau-scroll">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>N°</th>
              <th>Désignation</th>
              <th>Référence</th>
              <th>Dépôt</th>
              <th>Quantité</th>
              <th>Seuil</th>
              <th>Valeur</th>
              <th className="colonne-statut-stock">Statut</th>
              <th className="colonne-actions-stock">
                <span className="entete-actions-stock">
                  Actions
                  {rupturesAffichees.length > 0 && (
                    <input
                      type="checkbox"
                      className="case-selection"
                      title="Tout sélectionner"
                      checked={toutesSelectionnees}
                      onChange={basculerToutSelectionner}
                    />
                  )}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lignesAffichees.map((l, index) => (
              <tr key={l.id}>
                <td data-label="N°">{index + 1}</td>
                <td data-label="Désignation">{l.produitNom}</td>
                <td data-label="Référence">{l.reference || ""}</td>
                <td data-label="Dépôt">{l.depotNom}</td>
                <td data-label="Quantité"><strong className={classeQuantite(l)}>{l.quantite}</strong>
                {(reserves.get(`${l.varianteId}|${l.depotId}`) ?? 0) > 0 && (
                  <span className="sous-info nowrap" title="Restant à livrer des commandes clients de ce dépôt">
                    {" "}(dont {formaterMontant(reserves.get(`${l.varianteId}|${l.depotId}`) ?? 0)} réservés)
                  </span>
                )}
                {complementGrosDetail(l)}
              </td>
                <td data-label="Seuil">{l.seuilAlerte}</td>
                <td data-label="Valeur" className="nowrap">
                  {formaterMontant(valeurLigne(l))} {devise}
                </td>
                <td data-label="Statut" className="colonne-statut-stock">{aDetailler(l) ? (
                  peutGerer && l.grosVarianteId ? (
                    <button
                      type="button"
                      className="badge-a-detailler badge-cliquable"
                      title={`Déballer ${l.grosNom ?? ""} pour réapprovisionner cet article`}
                      onClick={() =>
                        setOuverture({
                          varianteGrosId: l.grosVarianteId as string,
                          depotId: l.depotId,
                          titre: `Déballer — ${l.grosNom ?? ""} (${l.depotNom})`,
                        })
                      }
                    >
                      <Icone nom="deballer" /> À déballer
                    </button>
                  ) : (
                    <span className="badge-a-detailler" title="Il reste des cartons (ou sacs…) à déballer dans ce dépôt">
                      À déballer
                    </span>
                  )
                ) : l.enRupture ? (
                  <span className="badge-rupture">Rupture</span>
                ) : null}
              </td>
                <td data-label="Actions" className="colonne-actions-stock">
                  {peutGerer && !!l.detailNom && l.quantite > 0 && (
                    <button
                      type="button"
                      className="bouton-ouvrir-stock"
                      title={`Déballer pour vendre au détail (${l.detailNom})`}
                      onClick={() =>
                        setOuverture({ varianteGrosId: l.varianteId, depotId: l.depotId, titre: `Déballer — ${l.produitNom} (${l.depotNom})` })
                      }
                    >
                      <Icone nom="deballer" /> Déballer
                    </button>
                  )}
                  {!!l.enRupture && (
                    <span className="actions-ligne">
                      <input
                        type="checkbox"
                        className="case-selection"
                        checked={selection.has(l.id)}
                        onChange={() => basculerSelection(l.id)}
                      />
                      {onCommander && (
                        <button
                          type="button"
                          className="bouton-commander-stock"
                          onClick={() => onCommander([versLigneAchatInitiale(l)])}
                        >
                          Commander
                        </button>
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {lignesAffichees.length === 0 && (
              <tr>
                <td colSpan={9} className="liste-vide">
                  {seulementRuptures ? "Aucune rupture de stock." : "Aucune ligne de stock."}
                </td>
              </tr>
            )}
            {Array.from({ length: Math.max(0, 10 - Math.max(1, lignesAffichees.length)) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                <td>&nbsp;</td>
                <td>&nbsp;</td>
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
      {lignesAffichees.length > 0 && (
        <div className="totaux">
          <div>
            {lignesAffichees.length} article{lignesAffichees.length > 1 ? "s" : ""} · {formaterMontant(quantiteTotale)} unité(s)
          </div>
          <div className="total-net">
            Valeur du stock : {formaterMontant(valeurTotale)} {devise}
          </div>
        </div>
      )}
      {ouverture && (
        <ModaleOuvrir
          session={session}
          varianteGrosId={ouverture.varianteGrosId}
          depotId={ouverture.depotId}
          onFermer={() => setOuverture(null)}
          onTermine={rechargerLignes}
        />
      )}
    </div>
  );
}

// --- Onglet Mouvements ---

interface LigneMouvementGroupe {
  varianteId: string;
  produitNom: string;
  reference: string;
  quantite: number;
}

/** Motifs proposés pendant la saisie (le motif reste libre et obligatoire). */
const MOTIFS_RAPIDES: Record<"sortie" | "ajustement", string[]> = {
  sortie: ["Erreur de saisie", "Consommation interne", "Article retiré de la vente"],
  ajustement: ["Recomptage", "Erreur de saisie", "Correction après inventaire"],
};

function FormulaireMouvementGroupe({
  session,
  depots,
  onAnnuler,
  onCree,
}: {
  session: Session;
  depots: DepotResume[];
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const [depotId, setDepotId] = useState(depots[0]?.id ?? "");
  // Sortie (corriger) ou Ajustement (quantité comptée). Les entrées passent par la
  // carte Entrée de stock (coût, recettes), les pertes par la carte Pertes (chiffrées).
  const [type, setType] = useState<"sortie" | "ajustement">("sortie");
  const [motif, setMotif] = useState("");
  const [terme, setTerme] = useState("");
  const [resultats, setResultats] = useState<VarianteAchat[]>([]);
  const [dropdownOuvert, setDropdownOuvert] = useState(false);
  const [lignes, setLignes] = useState<LigneMouvementGroupe[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  /** Stock de chaque article dans le dépôt choisi, avec son unité. */
  const [stockDepot, setStockDepot] = useState<Map<string, { quantite: number; unite: string }>>(new Map());

  useEffect(() => {
    if (!terme.trim()) {
      setResultats([]);
      return;
    }
    const identifiant = setTimeout(() => {
      rechercherVariantesAchat(session.boutiqueId, terme.trim()).then(setResultats);
    }, 200);
    return () => clearTimeout(identifiant);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terme, session.boutiqueId]);

  useEffect(() => {
    if (!depotId) return;
    listerStock(session.boutiqueId, depotId).then((liste) => {
      const stocks = new Map(liste.map((s) => [s.varianteId, { quantite: Number(s.quantite), unite: s.unite ?? "" }]));
      setStockDepot(stocks);
      // Ajustement : la quantité comptée part du stock du dépôt choisi.
      if (type === "ajustement") {
        setLignes((actuel) => actuel.map((l) => ({ ...l, quantite: stocks.get(l.varianteId)?.quantite ?? 0 })));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId, depotId]);

  const enStock = (varianteId: string) => stockDepot.get(varianteId)?.quantite ?? 0;
  const uniteDe = (varianteId: string) => stockDepot.get(varianteId)?.unite ?? "";
  const arrondi = (n: number) => Math.round(n * 100) / 100;

  // « ☰ Voir tout » : liste complète des articles, à cocher.
  const [tousLesArticles, setTousLesArticles] = useState<VarianteActive[] | null>(null);
  async function ouvrirTousLesArticles() {
    setTousLesArticles(await listerVariantesActives(session.boutiqueId));
  }

  function ajouterLigne(variante: VarianteAchat) {
    setLignes((actuel) => {
      if (actuel.some((l) => l.varianteId === variante.id)) return actuel;
      return [
        ...actuel,
        {
          varianteId: variante.id,
          produitNom: variante.produitNom,
          reference: variante.reference,
          quantite: type === "ajustement" ? enStock(variante.id) : 1,
        },
      ];
    });
    setTerme("");
    setResultats([]);
  }

  function changerType(nouveau: "sortie" | "ajustement") {
    setType(nouveau);
    // Ajustement : on part du stock actuel, il ne reste qu'à corriger ; Sortie : 1.
    setLignes((actuel) =>
      actuel.map((l) => ({ ...l, quantite: nouveau === "ajustement" ? enStock(l.varianteId) : 1 })),
    );
  }

  function modifierQuantite(varianteId: string, quantite: number) {
    setErreur(null);
    setLignes((actuel) => actuel.map((l) => (l.varianteId === varianteId ? { ...l, quantite } : l)));
  }

  function retirerLigne(varianteId: string) {
    setLignes((actuel) => actuel.filter((l) => l.varianteId !== varianteId));
  }

  const apres = (l: LigneMouvementGroupe) => (type === "sortie" ? enStock(l.varianteId) - l.quantite : l.quantite);
  const ecart = (l: LigneMouvementGroupe) => arrondi(l.quantite - enStock(l.varianteId));
  const sortiesImpossibles = type === "sortie" ? lignes.filter((l) => l.quantite > enStock(l.varianteId)) : [];
  const nombreAEnregistrer = type === "ajustement" ? lignes.filter((l) => ecart(l) !== 0).length : lignes.length;
  const signe = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    if (!depotId) return setErreur("Choisissez un dépôt.");
    if (lignes.length === 0) return setErreur("Ajoutez au moins un article.");
    if (!motif.trim()) return setErreur("Indiquez le motif (ex. Erreur de saisie, Recomptage).");
    setEnCours(true);
    try {
      try {
        await creerMouvementsGroupe({
          depotId,
          type,
          motif,
          utilisateurId: session.utilisateurId,
          lignes: lignes.map((l) => ({ varianteId: l.varianteId, quantite: l.quantite })),
        });
      } catch (e) {
        return setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
      }
      onCree();
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="formulaire-mouvement-groupe">
      <div className="modale-entete entete-fixe">
        <h3>Nouveau mouvement</h3>
        <div className="actions-formulaire">
          <button className="bouton-enregistrer" type="submit" disabled={enCours || sortiesImpossibles.length > 0}>
            {enCours ? "Enregistrement…" : `Enregistrer (${nombreAEnregistrer})`}
          </button>
          <button type="button" className="lien bouton-retour" onClick={onAnnuler}>
            ← Retour
          </button>
        </div>
      </div>
      <p className="regle-mouvement">
        {type === "sortie"
          ? "Sortie pour corriger le stock (erreur de saisie, consommation interne…). Une perte (périmé, abîmé, volé) se déclare plutôt dans la carte Pertes : elle y est chiffrée pour les rapports."
          : "Saisissez la quantité réellement comptée : l'appli calcule l'écart avec le stock du dépôt et le corrige. Les articles sans écart sont ignorés."}
      </p>
      {erreur && <div className="message-erreur">{erreur}</div>}
      {sortiesImpossibles.length > 0 && (
        <div className="message-erreur">
          Pas assez de stock dans ce dépôt :{" "}
          {sortiesImpossibles
            .map((l) => `${l.produitNom} (il y en a ${formaterQuantite(enStock(l.varianteId))})`)
            .join(", ")}
          .
        </div>
      )}
      <div className="colonnes-mouvement-groupe">
        <div className="colonne-recherche-groupe">
          <div className="ligne-champs-recherche-commande">
            <label>
              Dépôt
              <select value={depotId} onChange={(e) => setDepotId(e.target.value)}>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Type
              <select value={type} onChange={(e) => changerType(e.target.value as "sortie" | "ajustement")}>
                <option value="sortie">Sortie</option>
                <option value="ajustement">Ajustement (quantité comptée)</option>
              </select>
            </label>
            <label>
              Motif
              <input
                list="motifs-mouvement"
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                placeholder={`ex. ${MOTIFS_RAPIDES[type][0]}`}
              />
              <datalist id="motifs-mouvement">
                {MOTIFS_RAPIDES[type].map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </label>

            <div className="recherche-commande-combobox recherche-mouvement-groupe">
              <input
                placeholder="Rechercher un article à ajouter…"
                value={terme}
                onChange={(e) => setTerme(e.target.value)}
                onFocus={() => setDropdownOuvert(true)}
                onBlur={() => setDropdownOuvert(false)}
              />
              <button
                type="button"
                className="bouton-tous-articles-entree"
                title="Voir tous les articles et en cocher plusieurs"
                onMouseDown={(e) => e.preventDefault()}
                onClick={ouvrirTousLesArticles}
              >
                <Icone nom="liste" /> Voir tout
              </button>
              {terme.trim() && dropdownOuvert && (
                <ul className="resultats-recherche">
                  {resultats
                    .filter((v) => !lignes.some((l) => l.varianteId === v.id))
                    .map((v) => (
                      <li
                        key={v.id}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          ajouterLigne(v);
                        }}
                      >
                        <span>
                          {v.produitNom} {v.reference && `(${v.reference})`}
                        </span>
                        <span className="sous-info">en stock {formaterQuantite(enStock(v.id))}</span>
                      </li>
                    ))}
                  {resultats.length === 0 && <li className="liste-vide">Aucun résultat.</li>}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="colonne-lignes-groupe">
          <div className="lignes-groupe-scrollable">
            <table className="tableau-catalogue carte-mobile">
              <thead>
                <tr>
                  <th className="colonne-numero-groupe">N°</th>
                  <th>Référence</th>
                  <th className="col-designation-groupe">Désignation</th>
                  <th>Stock (dépôt)</th>
                  <th>{type === "sortie" ? "Quantité à sortir" : "Quantité comptée"}</th>
                  <th>{type === "sortie" ? "Après" : "Écart"}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lignes.map((l, index) => (
                  <tr key={l.varianteId}>
                    <td data-label="N°" className="colonne-numero-groupe">{index + 1}</td>
                    <td data-label="Référence">{l.reference || ""}</td>
                    <td data-label="Désignation" className="col-designation-groupe">{l.produitNom}</td>
                    <td data-label="Stock (dépôt)" className="nowrap">
                      {formaterQuantite(enStock(l.varianteId))}
                      {uniteDe(l.varianteId) && <span className="sous-info"> {uniteDe(l.varianteId)}</span>}
                    </td>
                    <td data-label={type === "sortie" ? "Quantité à sortir" : "Quantité comptée"}>
                      <input
                        type="number"
                        min={type === "ajustement" ? 0 : 0.01}
                        step="any"
                        value={l.quantite}
                        onChange={(e) => modifierQuantite(l.varianteId, Number(e.target.value))}
                      />
                    </td>
                    <td data-label={type === "sortie" ? "Après" : "Écart"} className="nowrap">
                      {type === "sortie" ? (
                        <strong className={apres(l) < 0 ? "texte-erreur" : undefined}>
                          {apres(l) < 0 ? "−" : ""}
                          {formaterQuantite(apres(l))}
                        </strong>
                      ) : (
                        <strong className={ecart(l) < 0 ? "quantite-sortie" : ecart(l) > 0 ? "quantite-entree" : "sous-info"}>
                          {ecart(l) === 0 ? "aucun" : `${signe(ecart(l))}${formaterQuantite(ecart(l))}`}
                        </strong>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="bouton-retirer-ligne-groupe"
                        title="Retirer de la liste"
                        onClick={() => retirerLigne(l.varianteId)}
                      >
                        <Icone nom="fermer" />
                      </button>
                    </td>
                  </tr>
                ))}
                {Array.from({ length: Math.max(0, 10 - lignes.length) }).map((_, i) => (
                  <tr key={`vide-${i}`} className="ligne-groupe-vide">
                    {Array.from({ length: 7 }).map((__, j) => (
                      <td key={j}>&nbsp;</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {tousLesArticles && (
        <ModaleTousLesArticles
          articles={tousLesArticles}
          stockDepot={new Map([...stockDepot].map(([id, s]) => [id, s.quantite]))}
          dejaAjoutes={new Set(lignes.map((l) => l.varianteId))}
          avecRecette={null}
          onAjouter={(choisis) => {
            choisis.forEach(ajouterLigne);
            setTousLesArticles(null);
          }}
          onFermer={() => setTousLesArticles(null)}
        />
      )}
    </form>
  );
}

// --- Onglet Transferts ---

interface LigneTransfertGroupe {
  varianteId: string;
  produitNom: string;
  reference: string;
  quantite: number;
}

function FormulaireTransfert({
  session,
  depots,
  onAnnuler,
  onCree,
}: {
  session: Session;
  depots: DepotResume[];
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const [depotSourceId, setDepotSourceId] = useState(depots[0]?.id ?? "");
  const [depotDestinationId, setDepotDestinationId] = useState(depots[1]?.id ?? "");
  const [terme, setTerme] = useState("");
  const [resultats, setResultats] = useState<VarianteAchat[]>([]);
  const [dropdownOuvert, setDropdownOuvert] = useState(false);
  const [lignes, setLignes] = useState<LigneTransfertGroupe[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  /** Stock de chaque article dans chaque dépôt (clé « dépôt|article »), avec son unité. */
  const [stocks, setStocks] = useState<Map<string, number>>(new Map());
  const [unites, setUnites] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    if (!terme.trim()) {
      setResultats([]);
      return;
    }
    const identifiant = setTimeout(() => {
      rechercherVariantesAchat(session.boutiqueId, terme.trim()).then(setResultats);
    }, 200);
    return () => clearTimeout(identifiant);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terme, session.boutiqueId]);

  useEffect(() => {
    listerStock(session.boutiqueId).then((liste) => {
      setStocks(new Map(liste.map((s) => [`${s.depotId}|${s.varianteId}`, Number(s.quantite)])));
      setUnites(new Map(liste.map((s) => [s.varianteId, s.unite ?? ""])));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);

  const stockDans = (depotId: string, varianteId: string) => stocks.get(`${depotId}|${varianteId}`) ?? 0;

  // « ☰ Voir tout » : liste complète des articles, à cocher.
  const [tousLesArticles, setTousLesArticles] = useState<VarianteActive[] | null>(null);
  async function ouvrirTousLesArticles() {
    setTousLesArticles(await listerVariantesActives(session.boutiqueId));
  }

  function ajouterLigne(variante: VarianteAchat) {
    setLignes((actuel) => {
      if (actuel.some((l) => l.varianteId === variante.id)) return actuel;
      return [
        ...actuel,
        { varianteId: variante.id, produitNom: variante.produitNom, reference: variante.reference, quantite: 1 },
      ];
    });
    setTerme("");
    setResultats([]);
  }

  function modifierQuantite(varianteId: string, quantite: number) {
    setErreur(null);
    setLignes((actuel) => actuel.map((l) => (l.varianteId === varianteId ? { ...l, quantite } : l)));
  }

  function retirerLigne(varianteId: string) {
    setLignes((actuel) => actuel.filter((l) => l.varianteId !== varianteId));
  }

  function inverserDepots() {
    setDepotSourceId(depotDestinationId);
    setDepotDestinationId(depotSourceId);
  }

  const memeDepot = !!depotSourceId && depotSourceId === depotDestinationId;
  const manques = lignes.filter((l) => l.quantite > stockDans(depotSourceId, l.varianteId));

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    if (!depotSourceId || !depotDestinationId) return setErreur("Choisissez les dépôts de départ et d'arrivée.");
    if (memeDepot) return setErreur("Les dépôts de départ et d'arrivée doivent être différents.");
    if (lignes.length === 0) return setErreur("Ajoutez au moins un article.");
    setEnCours(true);
    try {
      try {
        await creerTransfertsGroupe({
          depotSourceId,
          depotDestinationId,
          utilisateurId: session.utilisateurId,
          lignes: lignes.map((l) => ({ varianteId: l.varianteId, quantite: l.quantite })),
        });
      } catch (e) {
        return setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
      }
      onCree();
    } finally {
      setEnCours(false);
    }
  }

  if (depots.length < 2) {
    return (
      <div className="formulaire-mouvement-groupe">
        <div className="modale-entete entete-fixe">
          <h3>Nouveau transfert</h3>
          <button type="button" className="lien bouton-retour" onClick={onAnnuler}>
            ← Retour
          </button>
        </div>
        <p className="regle-mouvement">
          Un transfert déplace de la marchandise d'un dépôt à un autre : il faut au moins deux dépôts. Créez d'abord un
          deuxième dépôt (par exemple « Magasin » et « Boutique »).
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={soumettre} className="formulaire-mouvement-groupe">
      <div className="modale-entete entete-fixe">
        <h3>Nouveau transfert</h3>
        <div className="actions-formulaire">
          <button
            className="bouton-enregistrer"
            type="submit"
            disabled={enCours || memeDepot || manques.length > 0}
          >
            {enCours ? "Enregistrement…" : `Transférer (${lignes.length})`}
          </button>
          <button type="button" className="lien bouton-retour" onClick={onAnnuler}>
            ← Retour
          </button>
        </div>
      </div>
      {erreur && <div className="message-erreur">{erreur}</div>}
      {memeDepot && <div className="message-erreur">Choisissez deux dépôts différents.</div>}
      {manques.length > 0 && (
        <div className="message-erreur">
          Pas assez de stock au départ :{" "}
          {manques
            .map((l) => `${l.produitNom} (il y en a ${formaterQuantite(stockDans(depotSourceId, l.varianteId))})`)
            .join(", ")}
          .
        </div>
      )}
      <div className="colonnes-mouvement-groupe">
        <div className="colonne-recherche-groupe">
          <div className="ligne-champs-recherche-commande">
            <label>
              Dépôt de départ
              <select value={depotSourceId} onChange={(e) => setDepotSourceId(e.target.value)}>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="bouton-inverser-depots"
              title="Inverser départ et arrivée"
              onClick={inverserDepots}
            >
              ⇄
            </button>
            <label>
              Dépôt d'arrivée
              <select value={depotDestinationId} onChange={(e) => setDepotDestinationId(e.target.value)}>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
              </select>
            </label>
            <div className="recherche-commande-combobox recherche-mouvement-groupe">
              <input
                placeholder="Rechercher un article à transférer…"
                value={terme}
                onChange={(e) => setTerme(e.target.value)}
                onFocus={() => setDropdownOuvert(true)}
                onBlur={() => setDropdownOuvert(false)}
              />
              <button
                type="button"
                className="bouton-tous-articles-entree"
                title="Voir tous les articles et en cocher plusieurs"
                onMouseDown={(e) => e.preventDefault()}
                onClick={ouvrirTousLesArticles}
              >
                <Icone nom="liste" /> Voir tout
              </button>
              {terme.trim() && dropdownOuvert && (
                <ul className="resultats-recherche">
                  {resultats
                    .filter((v) => !lignes.some((l) => l.varianteId === v.id))
                    .map((v) => (
                      <li
                        key={v.id}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          ajouterLigne(v);
                        }}
                      >
                        <span>
                          {v.produitNom} {v.reference && `(${v.reference})`}
                        </span>
                        <span className="sous-info">au départ {formaterQuantite(stockDans(depotSourceId, v.id))}</span>
                      </li>
                    ))}
                  {resultats.length === 0 && <li className="liste-vide">Aucun résultat.</li>}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="colonne-lignes-groupe">
          <div className="lignes-groupe-scrollable">
            <table className="tableau-catalogue carte-mobile">
              <thead>
                <tr>
                  <th className="colonne-numero-groupe">N°</th>
                  <th>Référence</th>
                  <th className="col-designation-groupe">Désignation</th>
                  <th title="Stock du dépôt de départ, avant → après">Départ</th>
                  <th>Quantité</th>
                  <th title="Stock du dépôt d'arrivée, avant → après">Arrivée</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lignes.map((l, index) => {
                  const depart = stockDans(depotSourceId, l.varianteId);
                  const arrivee = stockDans(depotDestinationId, l.varianteId);
                  const unite = unites.get(l.varianteId);
                  return (
                    <tr key={l.varianteId}>
                      <td data-label="N°" className="colonne-numero-groupe">{index + 1}</td>
                      <td data-label="Référence">{l.reference || ""}</td>
                      <td data-label="Désignation" className="col-designation-groupe">{l.produitNom}</td>
                      <td data-label="Départ" className="nowrap">
                        <span className="sous-info">{formaterQuantite(depart)}</span> →{" "}
                        <strong className={depart - l.quantite < 0 ? "texte-erreur" : undefined}>
                          {depart - l.quantite < 0 ? "−" : ""}
                          {formaterQuantite(depart - l.quantite)}
                        </strong>
                        {unite && <span className="sous-info"> {unite}</span>}
                      </td>
                      <td data-label="Quantité">
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={l.quantite}
                          onChange={(e) => modifierQuantite(l.varianteId, Number(e.target.value))}
                        />
                      </td>
                      <td data-label="Arrivée" className="nowrap">
                        <span className="sous-info">{formaterQuantite(arrivee)}</span> →{" "}
                        <strong className="quantite-entree">{formaterQuantite(arrivee + l.quantite)}</strong>
                        {unite && <span className="sous-info"> {unite}</span>}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="bouton-retirer-ligne-groupe"
                          title="Retirer de la liste"
                          onClick={() => retirerLigne(l.varianteId)}
                        >
                          <Icone nom="fermer" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {Array.from({ length: Math.max(0, 10 - lignes.length) }).map((_, i) => (
                  <tr key={`vide-${i}`} className="ligne-groupe-vide">
                    {Array.from({ length: 7 }).map((__, j) => (
                      <td key={j}>&nbsp;</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {tousLesArticles && (
        <ModaleTousLesArticles
          articles={tousLesArticles}
          stockDepot={new Map(tousLesArticles.map((a) => [a.id, stockDans(depotSourceId, a.id)]))}
          dejaAjoutes={new Set(lignes.map((l) => l.varianteId))}
          avecRecette={null}
          onAjouter={(choisis) => {
            choisis.forEach(ajouterLigne);
            setTousLesArticles(null);
          }}
          onFermer={() => setTousLesArticles(null)}
        />
      )}
    </form>
  );
}

function OngletTransferts({ session }: { session: Session }) {
  const nomUtilisateur = useNomsUtilisateurs(session);
  const devise = useDevise();
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const peutVoirCout = !!session.permissions.voir_benefices_achat;
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [transferts, setTransferts] = useState<TransfertResume[]>([]);
  const [afficherForm, setAfficherForm] = useState(false);
  // Filtre de période (même composant que Stock → Historique) : par défaut les
  // 30 derniers jours ; toute la période choisie est chargée, sans plafond.
  const [periode, setPeriode] = useState<PeriodeHistorique>("30j");
  const [debutPerso, setDebutPerso] = useState(jourLocal(new Date()));
  const [finPerso, setFinPerso] = useState(jourLocal(new Date()));
  const [depotFiltre, setDepotFiltre] = useState("");
  const [terme, setTerme] = useState("");

  async function rafraichir() {
    const b = bornesPeriode(periode, debutPerso, finPerso);
    const depuis = b && !b[0].startsWith("0000") ? new Date(`${b[0]}T00:00:00`).toISOString() : null;
    const jusqua =
      b && !b[1].startsWith("9999") ? new Date(new Date(`${b[1]}T00:00:00`).getTime() + 86400000).toISOString() : null;
    const tous = await listerTransferts(session.boutiqueId, null, depuis, jusqua);
    // Un caissier ne voit que les transferts qui concernent son dépôt (source ou
    // destination) — le Patron/Gérant garde la vue globale.
    setTransferts(
      peutGerer || !session.depotNom
        ? tous
        : tous.filter((t) => t.depotSourceNom === session.depotNom || t.depotDestinationNom === session.depotNom),
    );
  }
  useEffect(() => {
    listerDepotsDetail(session.boutiqueId).then(setDepots);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);
  useEffect(() => {
    rafraichir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId, periode, debutPerso, finPerso]);

  const cle = terme.trim().toLowerCase();
  const nomsDepots = [...new Set(transferts.flatMap((t) => [t.depotSourceNom, t.depotDestinationNom]))].sort((a, b) =>
    a.localeCompare(b, "fr"),
  );
  const transfertsFiltres = transferts.filter(
    (t) =>
      dansPeriode(t.dateCreation, bornesPeriode(periode, debutPerso, finPerso)) &&
      (!depotFiltre || t.depotSourceNom === depotFiltre || t.depotDestinationNom === depotFiltre) &&
      (!cle || t.produitNom.toLowerCase().includes(cle) || (t.reference ?? "").toLowerCase().includes(cle)),
  );
  // On compte (additionner cartons et kg n'aurait pas de sens) ; la valeur, elle, s'additionne.
  const articlesDifferents = new Set(transfertsFiltres.map((t) => t.varianteId ?? `${t.produitNom}|${t.reference}`)).size;
  const valeurDeplacee = Math.round(transfertsFiltres.reduce((total, t) => total + t.quantite * (t.prixAchat ?? 0), 0));
  // Dépôt d'où partent le plus de transferts sur la période.
  const envoisParDepot = transfertsFiltres.reduce(
    (parDepot, t) => parDepot.set(t.depotSourceNom, (parDepot.get(t.depotSourceNom) ?? 0) + 1),
    new Map<string, number>(),
  );
  const premierExpediteur = [...envoisParDepot.entries()].sort((a, b) => b[1] - a[1])[0];
  const colonnesExport: ColonneExport[] = [
    { cle: "date", libelle: "Date" },
    { cle: "article", libelle: "Article" },
    { cle: "de", libelle: "De" },
    { cle: "vers", libelle: "Vers" },
    { cle: "quantite", libelle: "Quantité" },
    { cle: "unite", libelle: "Unité" },
    ...(peutVoirCout ? [{ cle: "valeur", libelle: `Valeur (${devise})` }] : []),
    { cle: "faitPar", libelle: "Fait par" },
  ];
  const lignesExport = transfertsFiltres.map((t) => ({
    date: dateHeure(t.dateCreation),
    article: t.produitNom + (t.reference ? ` (${t.reference})` : ""),
    de: t.depotSourceNom,
    vers: t.depotDestinationNom,
    quantite: t.quantite,
    unite: t.unite ?? "",
    valeur: Math.round(t.quantite * (t.prixAchat ?? 0)),
    faitPar: nomUtilisateur(t.utilisateurId),
  }));

  return (
    <div className="onglet-transferts liste-dettes-credits">
      <div className="tuiles-fiche">
        <div className="tuile-fiche">
          <span className="sous-info">Transferts</span>
          <strong>{transfertsFiltres.length}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Articles différents</span>
          <strong>{articlesDifferents}</strong>
        </div>
        {peutVoirCout && (
          <div className="tuile-fiche" title="Quantités déplacées × coût moyen actuel de chaque article">
            <span className="sous-info">Valeur déplacée</span>
            <strong>
              ≈ {formaterMontant(valeurDeplacee)} {devise}
            </strong>
          </div>
        )}
        <div
          {...(premierExpediteur || depotFiltre
            ? tuileFiltre(!!depotFiltre && depotFiltre === premierExpediteur?.[0], () =>
                setDepotFiltre(depotFiltre && depotFiltre === premierExpediteur?.[0] ? "" : (premierExpediteur?.[0] ?? "")),
              )
            : { className: "tuile-fiche" })}
        >
          <span className="sous-info">Dépôt qui envoie le plus</span>
          <strong>
            {premierExpediteur
              ? `${premierExpediteur[0]} (${premierExpediteur[1]} transfert${premierExpediteur[1] > 1 ? "s" : ""})`
              : "—"}
          </strong>
        </div>
      </div>
      <div className="barre-actions barre-actions-avec-onglets barre-filtres-historique">
        <FiltrePeriodeHistorique
          periode={periode}
          setPeriode={setPeriode}
          debutPerso={debutPerso}
          setDebutPerso={setDebutPerso}
          finPerso={finPerso}
          setFinPerso={setFinPerso}
        />
        {nomsDepots.length > 1 && (
          <select value={depotFiltre} onChange={(e) => setDepotFiltre(e.target.value)}>
            <option value="">Tous les dépôts</option>
            {nomsDepots.map((nom) => (
              <option key={nom} value={nom}>
                {nom}
              </option>
            ))}
          </select>
        )}
        <input
          type="search"
          className="champ-recherche-mouvements"
          placeholder="Rechercher un article (nom ou référence)…"
          value={terme}
          onChange={(e) => setTerme(e.target.value)}
        />
        <BoutonsExport titre="Transferts de stock" colonnes={colonnesExport} lignes={lignesExport} compact />
        {peutGerer && !afficherForm && (
          <span className="actions-ligne">
            <button type="button" className="bouton-ajouter-variante" onClick={() => setAfficherForm(true)}>
              + Nouveau transfert
            </button>
          </span>
        )}
      </div>
      {afficherForm && (
        <div className="fond-modale" onClick={() => setAfficherForm(false)}>
          <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
            <FormulaireTransfert
              session={session}
              depots={depots}
              onAnnuler={() => setAfficherForm(false)}
              onCree={() => {
                setAfficherForm(false);
                rafraichir();
              }}
            />
          </div>
        </div>
      )}
      <div className="zone-tableau-scroll">
      <table className="tableau-catalogue carte-mobile">
        <thead>
          <tr>
            <th>Date</th>
            <th>Désignation</th>
            <th>De</th>
            <th>Vers</th>
            <th>Quantité</th>
            <th>Fait par</th>
          </tr>
        </thead>
        <tbody>
          {transfertsFiltres.map((t) => (
            <tr key={t.id}>
              <td data-label="Date" className="nowrap">{dateHeure(t.dateCreation)}</td>
              <td data-label="Désignation">
                {t.produitNom} {t.reference && <span className="sous-info">({t.reference})</span>}
              </td>
              <td data-label="De">{t.depotSourceNom}</td>
              <td data-label="Vers">{t.depotDestinationNom}</td>
              <td data-label="Quantité" className="nowrap">
                {formaterQuantite(t.quantite)}
                {t.unite && <span className="sous-info"> {t.unite}</span>}
              </td>
              <td data-label="Fait par">{nomUtilisateur(t.utilisateurId)}</td>
            </tr>
          ))}
          {transfertsFiltres.length === 0 && (
            <tr>
              <td colSpan={6} className="liste-vide">
                {transferts.length === 0 ? "Aucun transfert." : "Aucun transfert pour ces filtres."}
              </td>
            </tr>
          )}
          {Array.from({ length: Math.max(0, 10 - Math.max(1, transfertsFiltres.length)) }).map((_, i) => (
            <tr key={`vide-${i}`} className="ligne-groupe-vide">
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
      {transfertsFiltres.length > 0 && (
        <div className="totaux">
          <div>
            {transfertsFiltres.length} transfert{transfertsFiltres.length > 1 ? "s" : ""} · {articlesDifferents} article
            {articlesDifferents > 1 ? "s" : ""} différent{articlesDifferents > 1 ? "s" : ""}
          </div>
          {peutVoirCout && (
            <div className="total-net">
              Valeur déplacée : ≈ {formaterMontant(valeurDeplacee)} {devise}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// --- Onglet Inventaire ---

/** Saisie libre jusqu'à confirmation explicite (Entrée ou ✓), comme les Mouvements. */
/** Écart d'inventaire : « +2 » en vert (surplus), « −3 » en rouge (manquant), « 0 » discret. */
function EcartInventaire({ valeur, montant = false }: { valeur: number; montant?: boolean }) {
  if (valeur === 0) return <span className="sous-info">0</span>;
  return (
    <strong className={valeur < 0 ? "quantite-sortie" : "quantite-entree"}>
      {valeur > 0 ? "+" : "−"}
      {montant ? formaterMontant(Math.abs(valeur)) : formaterQuantite(valeur)}
    </strong>
  );
}

function LigneInventaireEditable({
  ligne,
  onSaisie,
  onEnregistrer,
}: {
  ligne: LigneInventaireDetail;
  /** Nombre tapé mais pas encore enregistré (null = case vide ou invalide). */
  onSaisie: (id: string, valeur: number | null) => void;
  onEnregistrer: (id: string, valeur: number) => Promise<void>;
}) {
  const [valeur, setValeur] = useState(String(ligne.qtePhysique));
  const champ = useRef<HTMLInputElement>(null);
  // La quantité a changé ailleurs (scan +1) : la case doit suivre, sinon son
  // ancien nombre serait réenregistré par-dessus. Jamais pendant la frappe.
  useEffect(() => {
    if (document.activeElement !== champ.current) setValeur(String(ligne.qtePhysique));
  }, [ligne.qtePhysique]);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const nombreValeur = Number(valeur);
  const valeurValide = valeur.trim() !== "" && !Number.isNaN(nombreValeur);
  const modifie = valeurValide && nombreValeur !== ligne.qtePhysique;
  const ecartAffiche = valeurValide ? Math.round((nombreValeur - ligne.qteTheorique) * 100) / 100 : ligne.ecart;

  async function enregistrer() {
    if (!modifie) return;
    setEnCours(true);
    setErreur(null);
    try {
      await onEnregistrer(ligne.id, nombreValeur);
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <>
      <td data-label="Compté" className="col-nombre">
        <div className="saisie-inventaire">
          <input
            type="number"
            step="any"
            ref={champ}
            value={valeur}
            onChange={(e) => {
              const texte = e.target.value;
              setValeur(texte);
              onSaisie(ligne.id, texte.trim() === "" || Number.isNaN(Number(texte)) ? null : Number(texte));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") enregistrer();
            }}
            onBlur={() => {
              // Quitter la case enregistre ; laissée vide, elle reprend le nombre enregistré.
              if (valeurValide) enregistrer();
              else setValeur(String(ligne.qtePhysique));
            }}
          />
          {modifie && (
            <button type="button" className="lien-icone" title="Enregistrer" disabled={enCours} onClick={enregistrer}>
              ✓
            </button>
          )}
        </div>
        {erreur && <div className="message-erreur">{erreur}</div>}
      </td>
      <td data-label="Écart" className="col-nombre">
        <EcartInventaire valeur={ecartAffiche} />
      </td>
    </>
  );
}

function DetailInventaire({
  inventaireId,
  session,
  onRetour,
}: {
  inventaireId: string;
  session: Session;
  onRetour: () => void;
}) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const [inventaire, setInventaire] = useState<InventaireDetail | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const devise = useDevise();
  // Douchette / saisie d'un code-barres (Entrée) : +1 sur l'article, ajouté
  // à l'inventaire s'il n'y est pas encore.
  const [codeSaisi, setCodeSaisi] = useState("");
  const [dernierScan, setDernierScan] = useState<string | null>(null);
  const [erreurSaisie, setErreurSaisie] = useState<string | null>(null);
  const [termeAjout, setTermeAjout] = useState("");
  const [resultatsAjout, setResultatsAjout] = useState<VarianteDestockage[]>([]);
  const [listeAjoutOuverte, setListeAjoutOuverte] = useState(false);

  useEffect(() => {
    if (!termeAjout.trim()) {
      setResultatsAjout([]);
      return;
    }
    const identifiant = setTimeout(() => {
      rechercherVariantesDestockage(session.boutiqueId, termeAjout.trim()).then(setResultatsAjout);
    }, 200);
    return () => clearTimeout(identifiant);
  }, [termeAjout, session.boutiqueId]);

  async function ajouterArticle(varianteId: string, quantite: number): Promise<boolean> {
    if (!inventaire) return false;
      try {
        await ajouterLigneInventaire(inventaire.id, varianteId, quantite);
      } catch (e) {
        setErreurSaisie(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
        return false;
      }
      return true;
  }

  async function scanner(evenement: React.FormEvent) {
    evenement.preventDefault();
    const code = codeSaisi.trim();
    if (!code || !inventaire) return;
    setErreurSaisie(null);
    setCodeSaisi("");
    const ligne = inventaire.lignes.find((l) => l.codeBarres === code);
    if (ligne) {
      try {
        await enregistrerLigne(ligne.id, ligne.qtePhysique + 1);
        setDernierScan(`✓ ${ligne.produitNom} : ${ligne.qtePhysique + 1}`);
      } catch (e) {
        setErreurSaisie(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
      }
      return;
    }
    const trouve = await trouverVarianteParCodeBarres(session.boutiqueId, code);
    if (!trouve) {
      setErreurSaisie(`Aucun article avec le code-barres « ${code} ».`);
      return;
    }
    if (await ajouterArticle(trouve.id, 1)) {
      setDernierScan(`✓ ${trouve.produitNom} ajouté : 1`);
      rafraichir();
    }
  }

  async function rafraichir() {
    setInventaire((await obtenirInventaire(inventaireId)) ?? null);
  }
  useEffect(() => {
    rafraichir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inventaireId]);

  // Nombres tapés pas encore enregistrés : gardés ici pour que « Valider
  // l'inventaire » ou la fermeture de l'écran n'en perde aucun.
  const saisiesEnAttente = useRef(new Map<string, number>());
  // Un enregistrement à la fois, dans l'ordre : la validation attend le dernier.
  const dernierEnvoi = useRef<Promise<unknown>>(Promise.resolve());

  function noterSaisie(id: string, valeur: number | null) {
    if (valeur === null) saisiesEnAttente.current.delete(id);
    else saisiesEnAttente.current.set(id, valeur);
  }

  function envoyerLigne(id: string, valeur: number) {
    saisiesEnAttente.current.delete(id);
    const envoi = dernierEnvoi.current.catch(() => undefined).then(() => modifierLigneInventaire(id, valeur));
    dernierEnvoi.current = envoi;
    return envoi;
  }

  useEffect(() => {
    const saisies = saisiesEnAttente.current;
    return () => {
      for (const [id, valeur] of [...saisies]) envoyerLigne(id, valeur).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inventaireId]);

  async function enregistrerLigne(id: string, valeur: number) {
    try {
      await envoyerLigne(id, valeur);
    } catch (e) {
      if (!saisiesEnAttente.current.has(id)) saisiesEnAttente.current.set(id, valeur);
      throw e;
    }
    await rafraichir();
  }

  async function valider() {
    setEnCours(true);
    setErreur(null);
    try {
      await dernierEnvoi.current.catch(() => undefined);
      for (const [id, valeur] of [...saisiesEnAttente.current]) await enregistrerLigne(id, valeur);
      await validerInventaire(inventaireId, session.utilisateurId);
      await rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  if (!inventaire) return <p>Chargement…</p>;
  const estValide = inventaire.statut === "valide";

  return (
    <>
      <div className="modale-entete">
        <div className="entete-detail-titre">
          <h3>Inventaire : {inventaire.depotNom}</h3>
          <span className="statut-inline">Statut : {estValide ? "Validé" : "En cours"}</span>
        </div>
        <div className="entete-detail-actions">
          {!estValide && peutGerer && (
            <button type="button" className="bouton-primaire bouton-enregistrer" onClick={valider} disabled={enCours}>
              {enCours ? "Validation…" : "Valider l'inventaire"}
            </button>
          )}
          <button type="button" className="lien bouton-retour" onClick={onRetour}>
            ← Retour
          </button>
        </div>
      </div>
      <div className="modale-corps corps-detail-inventaire">
        {erreur && <div className="message-erreur">{erreur}</div>}
      {!estValide && peutGerer && (
        <div className="barre-saisie-inventaire">
          <form onSubmit={scanner} className="champ-douchette">
            <input
              value={codeSaisi}
              onChange={(e) => setCodeSaisi(e.target.value)}
              placeholder="Scanner ou taper un code-barres, puis Entrée (+1)"
              autoFocus
            />
          </form>
          <div className="recherche-commande-combobox">
            <input
              placeholder="+ Ajouter un article absent de la liste…"
              value={termeAjout}
              onChange={(e) => setTermeAjout(e.target.value)}
              onFocus={() => setListeAjoutOuverte(true)}
              onBlur={() => setListeAjoutOuverte(false)}
            />
            {termeAjout.trim() && listeAjoutOuverte && (
              <ul className="resultats-recherche">
                {resultatsAjout
                  .filter((v) => !inventaire.lignes.some((l) => l.varianteId === v.id))
                  .map((v) => (
                    <li
                      key={v.id}
                      onMouseDown={async (e) => {
                        e.preventDefault();
                        setErreurSaisie(null);
                        if (await ajouterArticle(v.id, 0)) {
                          setTermeAjout("");
                          setDernierScan(`✓ ${v.produitNom} ajouté : saisissez la quantité comptée`);
                          rafraichir();
                        }
                      }}
                    >
                      <span>
                        {v.produitNom} {v.reference && `(${v.reference})`}
                      </span>
                    </li>
                  ))}
                {resultatsAjout.length === 0 && <li className="liste-vide">Aucun résultat.</li>}
              </ul>
            )}
          </div>
          {dernierScan && <span className="retour-douchette">{dernierScan}</span>}
          {erreurSaisie && <span className="message-erreur">{erreurSaisie}</span>}
        </div>
      )}
      <div className="zone-tableau-scroll zone-tableau-inventaire">
        <table className="tableau-catalogue carte-mobile tableau-inventaire">
          <thead>
            <tr>
              <th className="colonne-numero-groupe">N°</th>
              <th>Désignation</th>
              <th className="col-nombre">Théorique</th>
              <th className="col-nombre">Compté</th>
              <th className="col-nombre">Écart</th>
              <th className="col-nombre">Valeur théorique</th>
              <th className="col-nombre">Valeur comptée</th>
              <th className="col-nombre">Écart en valeur</th>
              <th className="col-nombre">CA période</th>
            </tr>
          </thead>
          <tbody>
            {inventaire.lignes.map((l, index) => (
              <tr key={l.id} className={l.ecart !== 0 ? "ligne-inventaire-ecart" : undefined}>
                <td data-label="N°" className="colonne-numero-groupe">
                  {index + 1}
                </td>
                <td data-label="Désignation">
                  {l.produitNom}
                  {l.reference && <span className="sous-info"> ({l.reference})</span>}
                </td>
                <td data-label="Théorique" className="col-nombre">
                  {formaterQuantite(l.qteTheorique)}
                </td>
                {estValide || !peutGerer ? (
                  <>
                    <td data-label="Compté" className="col-nombre">
                      {formaterQuantite(l.qtePhysique)}
                    </td>
                    <td data-label="Écart" className="col-nombre">
                      <EcartInventaire valeur={l.ecart} />
                    </td>
                  </>
                ) : (
                  <LigneInventaireEditable ligne={l} onSaisie={noterSaisie} onEnregistrer={enregistrerLigne} />
                )}
                <td data-label="Valeur théorique" className="col-nombre">
                  {formaterMontant(l.valeurTheorique)}
                </td>
                <td data-label="Valeur comptée" className="col-nombre">
                  {formaterMontant(l.valeurPhysique)}
                </td>
                <td data-label="Écart en valeur" className="col-nombre">
                  <EcartInventaire valeur={l.valeurEcart} montant />
                </td>
                <td data-label="CA période" className="col-nombre">
                  {formaterMontant(l.caPeriode)}
                </td>
              </tr>
            ))}
            {inventaire.lignes.length === 0 && (
              <tr>
                <td colSpan={9} className="liste-vide">
                  Aucune ligne (aucun stock dans ce dépôt au démarrage de l'inventaire).
                </td>
              </tr>
            )}
            {Array.from({ length: Math.max(0, 10 - Math.max(1, inventaire.lignes.length)) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                {Array.from({ length: 9 }).map((__, j) => (
                  <td key={j}>&nbsp;</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Totaux hors du défilement : toujours visibles sous le tableau. */}
      {inventaire.lignes.length > 0 && (
        <div className="totaux-inventaire">
          <div className="total-inventaire">
            <span className="sous-info">Articles</span>
            <strong>{inventaire.lignes.length}</strong>
            <span className="sous-info">{inventaire.lignes.filter((l) => l.ecart !== 0).length} avec écart</span>
          </div>
          <div className="total-inventaire">
            <span className="sous-info">Valeur théorique</span>
            <strong>
              {formaterMontant(inventaire.valeurTheorique)} {devise}
            </strong>
          </div>
          <div className="total-inventaire">
            <span className="sous-info">Valeur comptée</span>
            <strong>
              {formaterMontant(inventaire.valeurPhysique)} {devise}
            </strong>
          </div>
          <div
            className={`total-inventaire${inventaire.ecartValeur < 0 ? " total-negatif" : inventaire.ecartValeur > 0 ? " total-positif" : ""}`}
          >
            <span className="sous-info">Écart en valeur</span>
            <strong>
              {inventaire.ecartValeur > 0 ? "+" : inventaire.ecartValeur < 0 ? "−" : ""}
              {formaterMontant(Math.abs(inventaire.ecartValeur))} {devise}
            </strong>
            <span className="sous-info">
              {inventaire.ecartValeur < 0 ? "manquant" : inventaire.ecartValeur > 0 ? "surplus" : "aucun écart"}
            </span>
          </div>
          <div className="total-inventaire">
            <span className="sous-info">CA de la période</span>
            <strong>
              {formaterMontant(inventaire.caPeriode)} {devise}
            </strong>
          </div>
        </div>
      )}
      </div>
    </>
  );
}

function OngletInventaire({ session }: { session: Session }) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const [vue, setVue] = useState<"liste" | "detail">("liste");
  const [inventaires, setInventaires] = useState<InventaireResume[]>([]);
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [depotChoisi, setDepotChoisi] = useState("");
  const [inventaireSelectionneId, setInventaireSelectionneId] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  // « Comptage à zéro » : chaque article part de 0 ; ce qui n'est pas compté
  // sera considéré comme absent à la validation (stock très faux à reprendre).
  const [aZero, setAZero] = useState(false);
  // Carte « Inventaires en cours » : la liste n'affiche que ceux-là.
  const [enCoursSeulement, setEnCoursSeulement] = useState(false);

  async function rafraichir() {
    const tous = await listerInventaires(session.boutiqueId);
    setInventaires(peutGerer || !session.depotNom ? tous : tous.filter((i) => i.depotNom === session.depotNom));
  }
  useEffect(() => {
    rafraichir();
    listerDepotsDetail(session.boutiqueId).then((liste) => {
      setDepots(liste);
      if (liste[0]) setDepotChoisi(liste[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nomUtilisateur = useNomsUtilisateurs(session);
  const devise = useDevise();
  const enCoursListe = inventaires.filter((i) => i.statut !== "valide");
  const valides = inventaires.filter((i) => i.statut === "valide");
  const inventairesAffiches = enCoursSeulement ? enCoursListe : inventaires;
  const dernierValide = valides[0];
  const ecartValide = valides.reduce((total, i) => total + i.ecartValeur, 0);
  // Un seul inventaire en cours par dépôt : le bouton reprend celui qui existe.
  const inventaireEnCoursDuDepot = enCoursListe.find((i) => i.depotId === depotChoisi);
  const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

  function ouvrir(id: string) {
    setInventaireSelectionneId(id);
    setVue("detail");
  }

  async function demarrer() {
    if (!depotChoisi) return;
    setEnCours(true);
    setErreur(null);
    try {
      const id = await demarrerInventaire(session.boutiqueId, depotChoisi, session.utilisateurId, aZero);
      await rafraichir();
      setInventaireSelectionneId(id);
      setVue("detail");
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="liste-dettes-credits">
      <div className="tuiles-fiche">
        <div
          {...tuileFiltre(
            enCoursSeulement,
            () => setEnCoursSeulement(!enCoursSeulement),
            enCoursListe.length > 0 ? "tuile-fiche--attention" : "",
          )}
        >
          <span className="sous-info">Inventaires en cours</span>
          <strong>{enCoursListe.length}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Dernier inventaire validé</span>
          <strong>{dernierValide ? `${jour(dernierValide.dateValidation ?? dernierValide.dateCreation)} · ${dernierValide.depotNom}` : "—"}</strong>
        </div>
        <div className={`tuile-fiche${ecartValide < 0 ? " tuile-fiche--alerte" : ""}`}>
          <span className="sous-info">Écart des inventaires validés</span>
          <strong className="nowrap">
            {ecartValide > 0 ? "+" : ""}
            {formaterMontant(ecartValide)} {devise}
          </strong>
        </div>
      </div>
      {vue === "detail" && inventaireSelectionneId && (
        <div className="fond-modale" onClick={() => setVue("liste")}>
          <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
            <DetailInventaire
              inventaireId={inventaireSelectionneId}
              session={session}
              onRetour={() => {
                setVue("liste");
                rafraichir();
              }}
            />
          </div>
        </div>
      )}
      {erreur && <div className="message-erreur">{erreur}</div>}
      <div className="barre-actions barre-actions-avec-onglets">
        {peutGerer && (
          <>
            <select value={depotChoisi} onChange={(e) => setDepotChoisi(e.target.value)}>
              {depots.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nom}
                </option>
              ))}
            </select>
            {inventaireEnCoursDuDepot ? (
              <span className="actions-ligne">
                <span className="sous-info">Un inventaire est déjà en cours sur ce dépôt.</span>
                <button type="button" className="bouton-primaire" onClick={() => ouvrir(inventaireEnCoursDuDepot.id)}>
                  Reprendre l'inventaire en cours
                </button>
              </span>
            ) : (
              <>
                <label className="case-a-cocher" title="Chaque article part de 0 : ce qui n'est pas compté sera considéré comme absent à la validation.">
                  <input type="checkbox" checked={aZero} onChange={(e) => setAZero(e.target.checked)} />
                  Comptage à zéro
                </label>
                <span className="actions-ligne">
                  <button type="button" className="bouton-primaire" onClick={demarrer} disabled={enCours || !depotChoisi}>
                    {enCours ? "Démarrage…" : "Démarrer un inventaire"}
                  </button>
                </span>
              </>
            )}
          </>
        )}
      </div>
      <div className="zone-tableau-scroll">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>Date</th>
              <th>Dépôt</th>
              <th>Statut</th>
              <th>Articles</th>
              <th>Manquants</th>
              <th>Surplus</th>
              <th>Écart</th>
              <th>Fait par</th>
            </tr>
          </thead>
          <tbody>
            {inventairesAffiches.map((i) => (
              <tr key={i.id} onClick={() => ouvrir(i.id)} title="Ouvrir cet inventaire">
                <td data-label="Date" title={new Date(i.dateCreation).toLocaleString("fr-FR")}>{jour(i.dateCreation)}</td>
                <td data-label="Dépôt">{i.depotNom}</td>
                <td data-label="Statut">{i.statut === "valide" ? (
                    <span className="badge-recue">Validé</span>
                  ) : (
                    <span className="badge-commandee">En cours</span>
                  )}</td>
                <td data-label="Articles">{i.nombreArticles}</td>
                <td data-label="Manquants"><span className={i.ecartsMoins > 0 ? "texte-erreur" : undefined}>{i.ecartsMoins}</span></td>
                <td data-label="Surplus">{i.ecartsPlus}</td>
                <td data-label="Écart" className="nowrap"><span className={i.ecartValeur < 0 ? "texte-erreur" : undefined}>
                    {i.ecartValeur > 0 ? "+" : ""}
                    {formaterMontant(i.ecartValeur)} {devise}
                  </span></td>
                <td data-label="Fait par">{nomUtilisateur(i.utilisateurId)}</td>
              </tr>
            ))}
            {inventaires.length === 0 && (
              <tr>
                <td colSpan={8} className="liste-vide">
                  Aucun inventaire.
                </td>
              </tr>
            )}
            {Array.from({ length: Math.max(0, 10 - Math.max(1, inventairesAffiches.length)) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                <td>&nbsp;</td>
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
    </div>
  );
}

// --- Entrée groupée depuis une sélection de ruptures (boutique sans fournisseur : fabrication propre) ---

interface LigneEntreeGroupee {
  varianteId: string;
  produitNom: string;
  depotId: string;
  depotNom: string;
  quantite: number;
  prixAchat: number;
  prixVente: number;
}

function EntreeGroupeeDepuisSelection({
  session,
  lignes,
  onAnnuler,
  onCreee,
}: {
  session: Session;
  lignes: LigneAchatInitiale[];
  onAnnuler: () => void;
  onCreee: () => void;
}) {
  const [lignesEditees, setLignesEditees] = useState<LigneEntreeGroupee[]>(
    lignes.map((l) => ({
      varianteId: l.varianteId,
      produitNom: l.produitNom,
      depotId: l.depotId,
      depotNom: l.depotNom,
      quantite: 1,
      prixAchat: l.prixAchat,
      prixVente: l.prixVente,
    })),
  );
  const [motif, setMotif] = useState("Réapprovisionnement (production)");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  function modifierLigne(varianteId: string, champs: Partial<LigneEntreeGroupee>) {
    setLignesEditees((actuel) => actuel.map((l) => (l.varianteId === varianteId ? { ...l, ...champs } : l)));
  }

  function retirerLigne(varianteId: string) {
    setLignesEditees((actuel) => actuel.filter((l) => l.varianteId !== varianteId));
  }

  async function confirmer() {
    setErreur(null);
    if (lignesEditees.length === 0) {
      setErreur("Aucun article à enregistrer.");
      return;
    }
    setEnCours(true);
    try {
      for (const ligne of lignesEditees) {
        try {
          await creerEntreeProduction({
            varianteId: ligne.varianteId,
            depotId: ligne.depotId,
            quantite: ligne.quantite,
            prixAchat: ligne.prixAchat,
            prixVente: ligne.prixVente,
            motif,
            utilisateurId: session.utilisateurId,
          });
        } catch (e) {
          setErreur(`${ligne.produitNom} : ${e instanceof ErreurStock ? e.message : "Erreur inattendue."}`);
          return;
        }
      }
      onCreee();
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="detail-produit">
      <div className="entete-detail entete-fixe">
        <h3>Entrée de stock pour les produits en rupture ({lignesEditees.length})</h3>
        <div className="actions-formulaire">
          <button type="button" onClick={onAnnuler}>
            Annuler
          </button>
          <button
            type="button"
            className="bouton-primaire"
            onClick={confirmer}
            disabled={enCours || lignesEditees.length === 0}
          >
            {enCours ? "Enregistrement…" : "Confirmer l'entrée"}
          </button>
        </div>
      </div>
      {erreur && <div className="message-erreur">{erreur}</div>}
      <label>
        Motif
        <input value={motif} onChange={(e) => setMotif(e.target.value)} />
      </label>
      <div className="zone-tableau-scroll">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>Désignation</th>
              <th>Dépôt</th>
              <th>Quantité</th>
              <th>Coût unitaire</th>
              <th>Prix de vente</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lignesEditees.map((l) => (
              <tr key={l.varianteId}>
                <td data-label="Désignation">{l.produitNom}</td>
                <td data-label="Dépôt">{l.depotNom}</td>
                <td data-label="Quantité">
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={l.quantite}
                    onChange={(e) => modifierLigne(l.varianteId, { quantite: Number(e.target.value) })}
                  />
                </td>
                <td data-label="Coût unitaire">
                  <ChampMontant
                    value={String(l.prixAchat)}
                    onChange={(valeur) => modifierLigne(l.varianteId, { prixAchat: Number(valeur) || 0 })}
                  />
                </td>
                <td data-label="Prix de vente">
                  <ChampMontant
                    value={String(l.prixVente)}
                    onChange={(valeur) => modifierLigne(l.varianteId, { prixVente: Number(valeur) || 0 })}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="bouton-retirer-ligne-groupe"
                    title="Retirer de la liste"
                    onClick={() => retirerLigne(l.varianteId)}
                  >
                    <Icone nom="fermer" />
                  </button>
                </td>
              </tr>
            ))}
            {Array.from({ length: Math.max(0, 10 - lignesEditees.length) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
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
    </div>
  );
}

// --- Page principale ---
// Chaque section (Stock / Mouvements / Transferts / Inventaire) est un
// bouton-carte qui ouvre sa propre modale, même patron que Achats.tsx.

function ModaleStockNiveau({
  session,
  filtreRuptureInitial,
  onCommander,
  onFermer,
}: {
  session: Session;
  filtreRuptureInitial?: boolean;
  onCommander?: (lignes: LigneAchatInitiale[]) => void;
  onFermer: () => void;
}) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Stock" onFermer={onFermer} />
        <div className="modale-corps">
          <OngletStockNiveau session={session} filtreRuptureInitial={filtreRuptureInitial} onCommander={onCommander} />
        </div>
      </div>
    </div>
  );
}

// --- Onglet Pertes : sortie sans vente (périmé, casse, vol, don…) ---

interface LignePerte {
  varianteId: string;
  produitNom: string;
  reference: string;
  quantite: number;
  motif: MotifPerte;
  detail: string;
}

function FormulairePerte({
  session,
  depots,
  onAnnuler,
  onCree,
}: {
  session: Session;
  depots: DepotResume[];
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const devise = useDevise();
  const [depotId, setDepotId] = useState(depots[0]?.id ?? "");
  /** Motif donné aux articles ajoutés ; chaque ligne garde ensuite le sien. */
  const [motifParDefaut, setMotifParDefaut] = useState<MotifPerte>("perime");
  const [terme, setTerme] = useState("");
  const [resultats, setResultats] = useState<VarianteAchat[]>([]);
  const [dropdownOuvert, setDropdownOuvert] = useState(false);
  const [lignes, setLignes] = useState<LignePerte[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  /** Stock de chaque article dans le dépôt choisi, avec son unité et son coût moyen. */
  const [stockDepot, setStockDepot] = useState<Map<string, { quantite: number; unite: string; prixAchat: number }>>(
    new Map(),
  );

  useEffect(() => {
    if (!terme.trim()) {
      setResultats([]);
      return;
    }
    const identifiant = setTimeout(() => {
      rechercherVariantesAchat(session.boutiqueId, terme.trim()).then(setResultats);
    }, 200);
    return () => clearTimeout(identifiant);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terme, session.boutiqueId]);

  useEffect(() => {
    if (!depotId) return;
    listerStock(session.boutiqueId, depotId).then((liste) =>
      setStockDepot(
        new Map(
          liste.map((s) => [s.varianteId, { quantite: Number(s.quantite), unite: s.unite ?? "", prixAchat: Number(s.prixAchat) }]),
        ),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId, depotId]);

  const enStock = (varianteId: string) => stockDepot.get(varianteId)?.quantite ?? 0;
  const valeurLigne = (l: LignePerte) => Math.round(l.quantite * (stockDepot.get(l.varianteId)?.prixAchat ?? 0));

  // « ☰ Voir tout » : liste complète des articles, à cocher.
  const [tousLesArticles, setTousLesArticles] = useState<VarianteActive[] | null>(null);
  async function ouvrirTousLesArticles() {
    setTousLesArticles(await listerVariantesActives(session.boutiqueId));
  }

  function ajouterLigne(variante: VarianteAchat) {
    setLignes((actuel) => {
      if (actuel.some((l) => l.varianteId === variante.id)) return actuel;
      return [
        ...actuel,
        {
          varianteId: variante.id,
          produitNom: variante.produitNom,
          reference: variante.reference,
          quantite: 1,
          motif: motifParDefaut,
          detail: "",
        },
      ];
    });
    setTerme("");
    setResultats([]);
  }

  function modifierLigne(varianteId: string, champs: Partial<LignePerte>) {
    setErreur(null);
    setLignes((actuel) => actuel.map((l) => (l.varianteId === varianteId ? { ...l, ...champs } : l)));
  }

  function retirerLigne(varianteId: string) {
    setLignes((actuel) => actuel.filter((l) => l.varianteId !== varianteId));
  }

  const manques = lignes.filter((l) => l.quantite > enStock(l.varianteId));
  const sansPrecision = lignes.filter((l) => l.motif === "autre" && !l.detail.trim());
  const valeurTotale = lignes.reduce((t, l) => t + valeurLigne(l), 0);

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    if (!depotId) return setErreur("Choisissez un dépôt.");
    if (lignes.length === 0) return setErreur("Ajoutez au moins un article.");
    if (sansPrecision.length > 0) {
      return setErreur(`Précisez la raison pour : ${sansPrecision.map((l) => l.produitNom).join(", ")} (motif « Autre »).`);
    }
    setEnCours(true);
    try {
      try {
        await declarerPertesGroupe({
          depotId,
          utilisateurId: session.utilisateurId,
          lignes: lignes.map((l) => ({ varianteId: l.varianteId, quantite: l.quantite, motif: l.motif, detail: l.detail })),
        });
      } catch (e) {
        return setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
      }
      onCree();
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="formulaire-mouvement-groupe">
      <div className="modale-entete entete-fixe">
        <h3>Déclarer une perte</h3>
        <div className="actions-formulaire">
          <button className="bouton-enregistrer" type="submit" disabled={enCours || manques.length > 0}>
            {enCours ? "Enregistrement…" : `Déclarer (${lignes.length})`}
          </button>
          <button type="button" className="lien bouton-retour" onClick={onAnnuler}>
            ← Retour
          </button>
        </div>
      </div>
      <p className="regle-mouvement">
        Chaque article a son motif (ex. des yaourts périmés et un carton abîmé dans la même déclaration). La perte est
        valorisée au coût moyen actuel : ce montant restera figé dans les rapports.
      </p>
      {erreur && <div className="message-erreur">{erreur}</div>}
      {manques.length > 0 && (
        <div className="message-erreur">
          Pas assez de stock dans ce dépôt :{" "}
          {manques.map((l) => `${l.produitNom} (il y en a ${formaterQuantite(enStock(l.varianteId))})`).join(", ")}.
        </div>
      )}
      <div className="colonnes-mouvement-groupe">
        <div className="colonne-recherche-groupe">
          <div className="ligne-champs-recherche-commande">
            <label>
              Dépôt
              <select value={depotId} onChange={(e) => setDepotId(e.target.value)}>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
              </select>
            </label>
            <label title="Motif donné aux articles que vous ajoutez ; modifiable ligne par ligne">
              Motif des articles ajoutés
              <select value={motifParDefaut} onChange={(e) => setMotifParDefaut(e.target.value as MotifPerte)}>
                {MOTIFS_PERTE.map((m) => (
                  <option key={m.valeur} value={m.valeur}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="recherche-commande-combobox recherche-mouvement-groupe">
              <input
                placeholder="Rechercher un article perdu…"
                value={terme}
                onChange={(e) => setTerme(e.target.value)}
                onFocus={() => setDropdownOuvert(true)}
                onBlur={() => setDropdownOuvert(false)}
              />
              <button
                type="button"
                className="bouton-tous-articles-entree"
                title="Voir tous les articles et en cocher plusieurs"
                onMouseDown={(e) => e.preventDefault()}
                onClick={ouvrirTousLesArticles}
              >
                <Icone nom="liste" /> Voir tout
              </button>
              {terme.trim() && dropdownOuvert && (
                <ul className="resultats-recherche">
                  {resultats
                    .filter((v) => !lignes.some((l) => l.varianteId === v.id))
                    .map((v) => (
                      <li
                        key={v.id}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          ajouterLigne(v);
                        }}
                      >
                        <span>
                          {v.produitNom} {v.reference && `(${v.reference})`}
                        </span>
                        <span className="sous-info">en stock {formaterQuantite(enStock(v.id))}</span>
                      </li>
                    ))}
                  {resultats.length === 0 && <li className="liste-vide">Aucun résultat.</li>}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="colonne-lignes-groupe">
          <div className="barre-totaux-entree">
            <div className="resume-entree-stock">
              <strong>
                {lignes.length} article{lignes.length > 1 ? "s" : ""}
              </strong>
            </div>
            <div className="recap-paiement-entree">
              <div className="ligne-recap-entree">
                <span>Valeur de la perte</span>
                <strong className={valeurTotale > 0 ? "texte-erreur" : undefined}>
                  ≈ {formaterMontant(valeurTotale)} {devise}
                </strong>
              </div>
            </div>
          </div>
          <div className="lignes-groupe-scrollable">
            <table className="tableau-catalogue carte-mobile tableau-pertes-saisie">
              <thead>
                <tr>
                  <th className="colonne-numero-groupe">N°</th>
                  <th className="col-designation-groupe">Désignation</th>
                  <th title="Stock du dépôt, avant → après la perte">Stock</th>
                  <th>Quantité</th>
                  <th>Motif</th>
                  <th>Précision</th>
                  <th className="col-montant-entree">Valeur</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lignes.map((l, index) => {
                  const avant = enStock(l.varianteId);
                  const unite = stockDepot.get(l.varianteId)?.unite;
                  return (
                    <tr key={l.varianteId}>
                      <td data-label="N°" className="colonne-numero-groupe">{index + 1}</td>
                      <td data-label="Désignation" className="col-designation-groupe">
                        {l.produitNom}
                        {l.reference && <span className="sous-info"> ({l.reference})</span>}
                      </td>
                      <td data-label="Stock" className="nowrap">
                        <span className="sous-info">{formaterQuantite(avant)}</span> →{" "}
                        <strong className={avant - l.quantite < 0 ? "texte-erreur" : undefined}>
                          {avant - l.quantite < 0 ? "−" : ""}
                          {formaterQuantite(avant - l.quantite)}
                        </strong>
                        {unite && <span className="sous-info"> {unite}</span>}
                      </td>
                      <td data-label="Quantité">
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={l.quantite}
                          onChange={(e) => modifierLigne(l.varianteId, { quantite: Number(e.target.value) })}
                        />
                      </td>
                      <td data-label="Motif">
                        <select
                          value={l.motif}
                          onChange={(e) => modifierLigne(l.varianteId, { motif: e.target.value as MotifPerte })}
                        >
                          {MOTIFS_PERTE.map((m) => (
                            <option key={m.valeur} value={m.valeur}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td data-label="Précision">
                        <input
                          className={l.motif === "autre" && !l.detail.trim() ? "champ-obligatoire-vide" : undefined}
                          value={l.detail}
                          placeholder={l.motif === "autre" ? "Obligatoire" : "ex. lot du 12/09"}
                          onChange={(e) => modifierLigne(l.varianteId, { detail: e.target.value })}
                        />
                      </td>
                      <td data-label="Valeur" className="nowrap col-montant-entree">
                        {formaterMontant(valeurLigne(l))}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="bouton-retirer-ligne-groupe"
                          title="Retirer de la liste"
                          onClick={() => retirerLigne(l.varianteId)}
                        >
                          <Icone nom="fermer" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {Array.from({ length: Math.max(0, 10 - lignes.length) }).map((_, i) => (
                  <tr key={`vide-${i}`} className="ligne-groupe-vide">
                    {Array.from({ length: 8 }).map((__, j) => (
                      <td key={j}>&nbsp;</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {tousLesArticles && (
        <ModaleTousLesArticles
          articles={tousLesArticles}
          stockDepot={new Map([...stockDepot].map(([id, s]) => [id, s.quantite]))}
          dejaAjoutes={new Set(lignes.map((l) => l.varianteId))}
          avecRecette={null}
          onAjouter={(choisis) => {
            choisis.forEach(ajouterLigne);
            setTousLesArticles(null);
          }}
          onFermer={() => setTousLesArticles(null)}
        />
      )}
    </form>
  );
}

function OngletPertes({ session }: { session: Session }) {
  const nomUtilisateur = useNomsUtilisateurs(session);
  // Déclarer une perte : réservé à ceux qui gèrent le stock (sinon un vendeur
  // pourrait "perdre" de la marchandise pour couvrir un vol).
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const devise = useDevise();
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [pertes, setPertes] = useState<PerteResume[]>([]);
  const [afficherForm, setAfficherForm] = useState(false);
  const [perteAAnnuler, setPerteAAnnuler] = useState<PerteResume | null>(null);
  const [erreurPerte, setErreurPerte] = useState<string | null>(null);
  const [enCoursPerte, setEnCoursPerte] = useState(false);
  const [periode, setPeriode] = useState<PeriodeHistorique>("30j");
  const [debutPerso, setDebutPerso] = useState(jourLocal(new Date()));
  const [finPerso, setFinPerso] = useState(jourLocal(new Date()));
  const [motifFiltre, setMotifFiltre] = useState("");
  const [depotFiltre, setDepotFiltre] = useState("");
  const [terme, setTerme] = useState("");

  async function rafraichir() {
    const toutes = await listerPertes(session.boutiqueId);
    // Même règle que les transferts : sans droit de gestion, on ne voit que son dépôt.
    setPertes(peutGerer || !session.depotNom ? toutes : toutes.filter((p) => p.depotNom === session.depotNom));
  }
  useEffect(() => {
    listerDepotsDetail(session.boutiqueId).then(setDepots);
    rafraichir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);

  const cle = terme.trim().toLowerCase();
  const nomsDepots = [...new Set(pertes.map((p) => p.depotNom))].sort((a, b) => a.localeCompare(b, "fr"));
  const pertesFiltrees = pertes.filter(
    (p) =>
      dansPeriode(p.dateCreation, bornesPeriode(periode, debutPerso, finPerso)) &&
      (!motifFiltre || p.motif === motifFiltre) &&
      (!depotFiltre || p.depotNom === depotFiltre) &&
      (!cle || p.produitNom.toLowerCase().includes(cle) || (p.reference ?? "").toLowerCase().includes(cle)),
  );
  // Une perte annulée reste affichée (traçabilité) mais ne compte plus.
  const pertesActives = pertesFiltrees.filter((p) => !p.annulee);
  const valeurTotale = pertesActives.reduce((somme, p) => somme + p.valeur, 0);
  // On compte les articles (additionner cartons et kg n'aurait pas de sens) ; la valeur, elle, s'additionne.
  const articlesDifferents = new Set(pertesActives.map((p) => p.varianteId ?? `${p.produitNom}|${p.reference}`)).size;
  const colonnesExport: ColonneExport[] = [
    { cle: "date", libelle: "Date" },
    { cle: "article", libelle: "Article" },
    { cle: "depot", libelle: "Dépôt" },
    { cle: "motif", libelle: "Motif" },
    { cle: "detail", libelle: "Précision" },
    { cle: "quantite", libelle: "Quantité" },
    { cle: "unite", libelle: "Unité" },
    { cle: "valeur", libelle: `Valeur perdue (${devise})` },
    { cle: "faitPar", libelle: "Déclaré par" },
    { cle: "etat", libelle: "État" },
  ];
  const lignesExport = pertesFiltrees.map((p) => ({
    date: dateHeure(p.dateCreation),
    article: p.produitNom + (p.reference ? ` (${p.reference})` : ""),
    depot: p.depotNom,
    motif: libelleMotifPerte(p.motif),
    detail: p.detail,
    quantite: p.quantite,
    unite: p.unite ?? "",
    valeur: p.annulee ? 0 : p.valeur,
    faitPar: nomUtilisateur(p.utilisateurId),
    etat: p.annulee ? "Annulée" : "",
  }));
  const motifFrequent = [
    ...pertesActives.reduce((parMotif, p) => parMotif.set(p.motif, (parMotif.get(p.motif) ?? 0) + 1), new Map<string, number>()).entries(),
  ].sort((a, b) => b[1] - a[1])[0];

  async function confirmerAnnulation() {
    if (!perteAAnnuler) return;
    setEnCoursPerte(true);
    setErreurPerte(null);
    try {
      await annulerPerte(perteAAnnuler.id, session.utilisateurId);
    } catch (e) {
      setErreurPerte(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
      return;
    } finally {
      setEnCoursPerte(false);
    }
    setPerteAAnnuler(null);
    rafraichir();
  }

  return (
    <div className="liste-dettes-credits">
      <div className="tuiles-fiche">
        <div className="tuile-fiche">
          <span className="sous-info">Pertes</span>
          <strong>{pertesActives.length}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Articles différents</span>
          <strong>{articlesDifferents}</strong>
        </div>
        <div className={`tuile-fiche${valeurTotale > 0 ? " tuile-fiche--alerte" : ""}`}>
          <span className="sous-info">Valeur perdue</span>
          <strong className="nowrap">
            {formaterMontant(valeurTotale)} {devise}
          </strong>
        </div>
        <div
          {...(motifFrequent || motifFiltre
            ? tuileFiltre(!!motifFiltre && motifFiltre === motifFrequent?.[0], () =>
                setMotifFiltre(motifFiltre && motifFiltre === motifFrequent?.[0] ? "" : (motifFrequent?.[0] ?? "")),
              )
            : { className: "tuile-fiche" })}
        >
          <span className="sous-info">Motif le plus fréquent</span>
          <strong>{motifFrequent ? `${libelleMotifPerte(motifFrequent[0])} (${motifFrequent[1]})` : "—"}</strong>
        </div>
      </div>
      <div className="barre-actions barre-actions-avec-onglets barre-filtres-historique">
        <FiltrePeriodeHistorique
          periode={periode}
          setPeriode={setPeriode}
          debutPerso={debutPerso}
          setDebutPerso={setDebutPerso}
          finPerso={finPerso}
          setFinPerso={setFinPerso}
        />
        <select value={motifFiltre} onChange={(e) => setMotifFiltre(e.target.value)}>
          <option value="">Tous les motifs</option>
          {MOTIFS_PERTE.map((m) => (
            <option key={m.valeur} value={m.valeur}>
              {m.label}
            </option>
          ))}
        </select>
        {nomsDepots.length > 1 && (
          <select value={depotFiltre} onChange={(e) => setDepotFiltre(e.target.value)}>
            <option value="">Tous les dépôts</option>
            {nomsDepots.map((nom) => (
              <option key={nom} value={nom}>
                {nom}
              </option>
            ))}
          </select>
        )}
        <input
          type="search"
          className="champ-recherche-mouvements"
          placeholder="Rechercher un article (nom ou référence)…"
          value={terme}
          onChange={(e) => setTerme(e.target.value)}
        />
        <BoutonsExport titre="Pertes de stock" colonnes={colonnesExport} lignes={lignesExport} compact />
        {peutGerer && (
          <span className="actions-ligne">
            <button type="button" className="bouton-ajouter-variante" onClick={() => setAfficherForm(true)}>
              + Déclarer une perte
            </button>
          </span>
        )}
      </div>
      {erreurPerte && <div className="message-erreur">{erreurPerte}</div>}
      {perteAAnnuler && (
        <ModaleConfirmation
          titre="Annuler cette perte ?"
          description={`${formaterQuantite(perteAAnnuler.quantite)} × ${perteAAnnuler.produitNom} reviendront dans le stock du dépôt ${perteAAnnuler.depotNom}. La perte restera visible, marquée « Annulée ».`}
          labelConfirmer="Annuler la perte"
          dangereux
          enCours={enCoursPerte}
          onAnnuler={() => setPerteAAnnuler(null)}
          onConfirmer={confirmerAnnulation}
        />
      )}
      {afficherForm && (
        <div className="fond-modale" onClick={() => setAfficherForm(false)}>
          <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
            <FormulairePerte
              session={session}
              depots={depots}
              onAnnuler={() => setAfficherForm(false)}
              onCree={() => {
                setAfficherForm(false);
                rafraichir();
              }}
            />
          </div>
        </div>
      )}
      <div className="zone-tableau-scroll">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>Date</th>
              <th>Désignation</th>
              <th>Dépôt</th>
              <th>Motif</th>
              <th>Quantité</th>
              <th>Valeur perdue</th>
              <th>Déclaré par</th>
              {peutGerer && <th />}
            </tr>
          </thead>
          <tbody>
            {pertesFiltrees.map((p) => (
              <tr key={p.id} className={p.annulee ? "ligne-annulee" : undefined}>
                <td data-label="Date" className="nowrap">{dateHeure(p.dateCreation)}</td>
                <td data-label="Désignation">
                  {p.produitNom} {p.reference && `(${p.reference})`}
                </td>
                <td data-label="Dépôt">{p.depotNom}</td>
                <td data-label="Motif">
                  {libelleMotifPerte(p.motif)}{" "}
                  {p.annulee && <span className="badge-brouillon">Annulée</span>}
                  {p.detail && <span className="sous-info"> — {p.detail}</span>}
                </td>
                <td data-label="Quantité" className="nowrap">
                  {formaterQuantite(p.quantite)}
                  {p.unite && <span className="sous-info"> {p.unite}</span>}
                </td>
                <td data-label="Valeur perdue" className="nowrap">
                  {formaterMontant(p.valeur)} {devise}
                </td>
                <td data-label="Déclaré par">{nomUtilisateur(p.utilisateurId)}</td>
                {peutGerer && (
                  <td data-label="">
                    {!p.annulee && (
                      <button type="button" className="lien" onClick={() => setPerteAAnnuler(p)}>
                        Annuler
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {pertesFiltrees.length === 0 && (
              <tr>
                <td colSpan={8} className="liste-vide">
                  {pertes.length === 0 ? "Aucune perte déclarée." : "Aucune perte pour ces filtres."}
                </td>
              </tr>
            )}
            {Array.from({ length: Math.max(0, 10 - Math.max(1, pertesFiltrees.length)) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                {peutGerer && <td>&nbsp;</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pertesFiltrees.length > 0 && (
        <div className="totaux">
          <div>
            {pertesActives.length} perte{pertesActives.length > 1 ? "s" : ""} · {articlesDifferents} article{articlesDifferents > 1 ? "s" : ""} différent{articlesDifferents > 1 ? "s" : ""}
          </div>
          <div className="total-net">
            Valeur totale perdue : {formaterMontant(valeurTotale)} {devise}
          </div>
        </div>
      )}
    </div>
  );
}

function ModalePertes({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Pertes" onFermer={onFermer} />
        <div className="modale-corps">
          <OngletPertes session={session} />
        </div>
      </div>
    </div>
  );
}

// --- Onglet Déstockage : vendre à prix réduit un article qui dort ---

/** Article proposé au déstockage : stock total tous dépôts confondus. */
export interface ArticleDestockage {
  id: string;
  produitNom: string;
  reference: string;
  prixVente: number;
  prixAchat: number;
  quantiteStock: number;
}

const REDUCTIONS_RAPIDES = [10, 20, 30, 50] as const;

const DUREES_RAPIDES = [
  { label: "Sans date de fin", jours: 0 },
  { label: "1 semaine", jours: 7 },
  { label: "2 semaines", jours: 14 },
  { label: "1 mois", jours: 30 },
] as const;

function dansNJours(jours: number): string {
  const d = new Date();
  d.setDate(d.getDate() + jours);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function FormulaireDestockage({
  session,
  articleInitial,
  onAnnuler,
  onCree,
}: {
  session: Session;
  /** Article déjà choisi (ex. depuis Rapports → Produits dormants). */
  articleInitial?: ArticleDestockage;
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const devise = useDevise();
  const [articles, setArticles] = useState<ArticleDestockage[]>([]);
  const [dejaEnDestockage, setDejaEnDestockage] = useState<Set<string>>(new Set());
  const [chargement, setChargement] = useState(true);
  const [terme, setTerme] = useState("");
  // Articles choisis, dans l'ordre de sélection, chacun avec son prix de déstockage.
  const [selection, setSelection] = useState<{ article: ArticleDestockage; prixSaisi: string }[]>(
    articleInitial ? [{ article: articleInitial, prixSaisi: "" }] : [],
  );
  const [nomOperation, setNomOperation] = useState("");
  const [reductionCommune, setReductionCommune] = useState<number | null>(null);
  const [dateFin, setDateFin] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  // Seuls les articles qui ont du stock (tous dépôts confondus) peuvent être déstockés.
  useEffect(() => {
    Promise.all([listerStock(session.boutiqueId), listerDestockages(session.boutiqueId)]).then(
      ([lignesStock, destockages]) => {
        const parVariante = new Map<string, ArticleDestockage>();
        for (const l of lignesStock) {
          const existant = parVariante.get(l.varianteId);
          if (existant) existant.quantiteStock += l.quantite;
          else
            parVariante.set(l.varianteId, {
              id: l.varianteId,
              produitNom: l.produitNom,
              reference: l.reference ?? "",
              prixVente: l.prixVente,
              prixAchat: l.prixAchat,
              quantiteStock: l.quantite,
            });
        }
        setArticles(
          [...parVariante.values()].filter((a) => a.quantiteStock > 0).sort((a, b) => a.produitNom.localeCompare(b.produitNom)),
        );
        setDejaEnDestockage(new Set(destockages.filter((d) => d.statut === "en_cours").map((d) => d.varianteId)));
        setChargement(false);
      },
    );
  }, [session.boutiqueId]);

  const termeNormalise = terme.trim().toLowerCase();
  const articlesFiltres = termeNormalise
    ? articles.filter((a) => `${a.produitNom} ${a.reference}`.toLowerCase().includes(termeNormalise))
    : articles;
  const idsChoisis = new Set(selection.map((l) => l.article.id));

  const prixAppliquant = (article: ArticleDestockage, reduction: number | null) =>
    reduction === null ? "" : String(Math.round(article.prixVente * (1 - reduction / 100)));

  function basculerArticle(article: ArticleDestockage) {
    setErreur(null);
    setSelection((actuelle) =>
      actuelle.some((l) => l.article.id === article.id)
        ? actuelle.filter((l) => l.article.id !== article.id)
        : [...actuelle, { article, prixSaisi: prixAppliquant(article, reductionCommune) }],
    );
  }

  function appliquerReduction(reduction: number) {
    setReductionCommune(reduction);
    setSelection((actuelle) => actuelle.map((l) => ({ ...l, prixSaisi: prixAppliquant(l.article, reduction) })));
  }

  function modifierPrix(id: string, prixSaisi: string) {
    setReductionCommune(null);
    setSelection((actuelle) => actuelle.map((l) => (l.article.id === id ? { ...l, prixSaisi } : l)));
  }

  const lignes = selection.map((l) => {
    const prix = Number(l.prixSaisi) || 0;
    return {
      ...l,
      prix,
      valide: prix > 0 && prix < l.article.prixVente,
      reduction: prix > 0 ? Math.round((1 - prix / l.article.prixVente) * 100) : null,
      marge: prix - l.article.prixAchat,
    };
  });
  // Plusieurs articles, ou un nom saisi : on crée une opération de déstockage nommée.
  const utiliserOperation = selection.length > 1 || nomOperation.trim() !== "";
  const nomManquant = selection.length > 1 && !nomOperation.trim();
  const toutValide = lignes.length > 0 && lignes.every((l) => l.valide) && !nomManquant;
  const argentRecupere = lignes.reduce((somme, l) => somme + (l.valide ? l.article.quantiteStock * l.prix : 0), 0);
  const nombreAPerte = lignes.filter((l) => l.valide && l.marge < 0).length;

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    if (selection.length === 0) {
      setErreur("Choisissez au moins un article dans la liste.");
      return;
    }
    if (nomManquant) {
      setErreur("Donnez un nom à cette opération de déstockage.");
      return;
    }
    if (!toutValide) {
      setErreur("Chaque prix de déstockage doit être positif et inférieur au prix normal de l'article.");
      return;
    }
    setEnCours(true);
    try {
      try {
        if (utiliserOperation) {
          await demarrerOperationDestockage({
            boutiqueId: session.boutiqueId,
            nom: nomOperation.trim(),
            lignes: selection.map((l) => ({ varianteId: l.article.id, prixDestockage: Number(l.prixSaisi) })),
            dateFin: dateFin || null,
            utilisateurId: session.utilisateurId,
          });
        } else {
          await demarrerDestockage({
            varianteId: selection[0].article.id,
            prixDestockage: Number(selection[0].prixSaisi),
            dateFin: dateFin || null,
            utilisateurId: session.utilisateurId,
          });
        }
      } catch (e) {
        setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
        return;
      }
      onCree();
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="formulaire-destockage">
      <div className="modale-entete entete-fixe">
        <h3>Mettre en déstockage</h3>
        <div className="actions-formulaire">
          <button type="submit" className="bouton-primaire bouton-enregistrer" disabled={enCours || !toutValide}>
            {enCours ? "Enregistrement…" : `Mettre en déstockage (${selection.length})`}
          </button>
          <button type="button" className="lien bouton-retour" onClick={onAnnuler}>
            ← Retour
          </button>
        </div>
      </div>
      {erreur && <div className="message-erreur">{erreur}</div>}
      <div className="colonnes-destockage">
        <section className="colonne-articles-destockage">
          <h4>1. Choisissez un ou plusieurs articles</h4>
          <input
            placeholder="Rechercher par nom ou référence…"
            value={terme}
            onChange={(e) => setTerme(e.target.value)}
          />
          <ul className="liste-articles-destockage">
            {articlesFiltres.map((a) => {
              const deja = dejaEnDestockage.has(a.id);
              const choisi = idsChoisis.has(a.id);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    className={choisi ? "actif" : undefined}
                    disabled={deja}
                    onClick={() => basculerArticle(a)}
                  >
                    <input type="checkbox" checked={choisi} readOnly tabIndex={-1} disabled={deja} />
                    <span className="texte-article-destockage">
                      <span className="nom-article-destockage">
                        {a.produitNom} {a.reference && <span className="sous-info">({a.reference})</span>}
                      </span>
                      <span className="details-article-destockage">
                        Stock : {a.quantiteStock} · {formaterMontant(a.prixVente)} {devise}
                        {deja && <span className="badge-destockage">Déjà en déstockage</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {!chargement && articlesFiltres.length === 0 && (
              <li className="liste-vide">
                {articles.length === 0 ? "Aucun article en stock." : "Aucun article en stock ne correspond."}
              </li>
            )}
          </ul>
        </section>

        <section className="colonne-reglage-destockage">
          {selection.length === 0 ? (
            <div className="etat-vide-destockage">
              <span className="icone-etat-vide-destockage"><Icone nom="articles" /></span>
              <p>Cochez dans la liste le ou les articles à vendre moins cher.</p>
              <p className="note-aide">
                Le prix réduit s'appliquera automatiquement en caisse, jusqu'à la date de fin, jusqu'à ce que le stock
                soit épuisé, ou jusqu'à ce que vous l'arrêtiez.
              </p>
            </div>
          ) : (
            <>
              <label className="champ-nom-operation">
                {selection.length > 1 ? "Nom de l'opération" : "Nom de l'opération (facultatif)"}
                <input
                  value={nomOperation}
                  onChange={(e) => setNomOperation(e.target.value)}
                  placeholder="ex. Liquidation fin d'année, Fin de saison…"
                />
              </label>

              <h4>2. Nouveaux prix</h4>
              <div className="raccourcis-destockage">
                <span className="note-aide">Réduction pour {selection.length > 1 ? "tous" : "l'article"} :</span>
                {REDUCTIONS_RAPIDES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={reductionCommune === r ? "actif" : undefined}
                    onClick={() => appliquerReduction(r)}
                  >
                    −{r} %
                  </button>
                ))}
              </div>
              <div className="zone-tableau-destockage">
                <table className="tableau-catalogue carte-mobile">
                  <thead>
                    <tr>
                      <th>Article</th>
                      <th>Prix normal</th>
                      <th>Prix de déstockage</th>
                      <th>Marge / article</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {lignes.map((l) => (
                      <tr key={l.article.id}>
                        <td data-label="Article">
                          {l.article.produitNom}{" "}
                          {l.article.reference && <span className="sous-info">({l.article.reference})</span>}
                          <div className="sous-info">Stock : {l.article.quantiteStock}</div>
                        </td>
                        <td data-label="Prix normal">
                          {formaterMontant(l.article.prixVente)}
                          <div className="sous-info">coût {formaterMontant(l.article.prixAchat)}</div>
                        </td>
                        <td data-label="Prix de déstockage">
                          <div className="cellule-prix-destockage">
                            <ChampMontant
                              className={l.prix > 0 && !l.valide ? "champ-invalide" : undefined}
                              value={l.prixSaisi}
                              onChange={(valeur) => modifierPrix(l.article.id, valeur)}
                            />
                            {l.valide && <span className="badge-destockage">−{l.reduction} %</span>}
                          </div>
                        </td>
                        <td data-label="Marge / article">
                          {l.valide && (
                            <span className={l.marge < 0 ? "montant-negatif" : "montant-positif"}>
                              {l.marge < 0 ? "−" : "+"}
                              {formaterMontant(Math.abs(l.marge))}
                            </span>
                          )}
                        </td>
                        <td data-label="">
                          <button
                            type="button"
                            className="bouton-retirer-ligne-groupe"
                            title="Retirer de la sélection"
                            onClick={() => basculerArticle(l.article)}
                          >
                            <Icone nom="fermer" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h4>3. Jusqu'à quand ?</h4>
              <div className="raccourcis-destockage">
                {DUREES_RAPIDES.map((d) => {
                  const valeur = d.jours === 0 ? "" : dansNJours(d.jours);
                  return (
                    <button
                      key={d.label}
                      type="button"
                      className={dateFin === valeur ? "actif" : undefined}
                      onClick={() => setDateFin(valeur)}
                    >
                      {d.label}
                    </button>
                  );
                })}
                <input type="date" value={dateFin} min={dansNJours(0)} onChange={(e) => setDateFin(e.target.value)} />
              </div>

              <div className="resume-destockage">
                <div>
                  <span>{utiliserOperation ? "Opération" : "Déstockage"}</span>
                  <strong>
                    {utiliserOperation ? nomOperation.trim() || "(nom à saisir)" : selection[0].article.produitNom} ·{" "}
                    {selection.length} article{selection.length > 1 ? "s" : ""}
                  </strong>
                </div>
                <div>
                  <span>Si tout le stock est vendu</span>
                  <strong>
                    {lignes.some((l) => l.valide)
                      ? `${formaterMontant(Math.round(argentRecupere))} ${devise} récupérés`
                      : "—"}
                  </strong>
                </div>
                {nombreAPerte > 0 && (
                  <p className="alerte-perte-destockage">
                    {nombreAPerte} article{nombreAPerte > 1 ? "s" : ""} vendu{nombreAPerte > 1 ? "s" : ""} à perte : c'est
                    permis en déstockage, pour récupérer au moins une partie de l'argent.
                  </p>
                )}
                <div>
                  <span>Fin</span>
                  <strong>
                    {dateFin
                      ? `Le ${new Date(`${dateFin}T00:00:00`).toLocaleDateString("fr-FR")} ou au stock épuisé`
                      : "Au stock épuisé ou à l'arrêt manuel"}
                  </strong>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </form>
  );
}

function ModaleModifierDestockage({
  destockage,
  onAnnuler,
  onModifie,
}: {
  destockage: DestockageResume;
  onAnnuler: () => void;
  onModifie: () => void;
}) {
  const devise = useDevise();
  const [prixSaisi, setPrixSaisi] = useState(String(destockage.prixDestockage));
  const [dateFin, setDateFin] = useState(destockage.dateFin ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const prix = Number(prixSaisi) || 0;
  const valide = prix > 0 && prix < destockage.prixNormal;
  const reduction = valide ? Math.round((1 - prix / destockage.prixNormal) * 100) : null;
  const marge = prix - destockage.prixAchat;

  async function enregistrer(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    if (!valide) {
      setErreur("Le prix de déstockage doit être positif et inférieur au prix normal.");
      return;
    }
    setEnCours(true);
    try {
      await modifierDestockage(destockage.id, { prixDestockage: prix, dateFin: dateFin || null });
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
      return;
    } finally {
      setEnCours(false);
    }
    onModifie();
  }

  return (
    <div className="fond-modale" onClick={onAnnuler}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={enregistrer} className="formulaire-destockage">
          <div className="modale-entete entete-fixe">
            <h3>Modifier le déstockage</h3>
            <div className="actions-formulaire">
              <button type="submit" className="bouton-primaire" disabled={enCours || !valide}>
                {enCours ? "Enregistrement…" : "Enregistrer"}
              </button>
              <button type="button" className="lien bouton-retour" onClick={onAnnuler}>
                ← Retour
              </button>
            </div>
          </div>
          {erreur && <div className="message-erreur">{erreur}</div>}
          <div className="colonne-reglage-destockage">
            <div className="carte-article-destockage">
              <h4>
                {destockage.produitNom} {destockage.reference && <span className="sous-info">({destockage.reference})</span>}
              </h4>
              <div className="chiffres-article-destockage">
                <div>
                  <span className="note-aide">Stock restant</span>
                  <strong>{destockage.stockRestant}</strong>
                </div>
                <div>
                  <span className="note-aide">Prix normal</span>
                  <strong>
                    {formaterMontant(destockage.prixNormal)} {devise}
                  </strong>
                </div>
                <div>
                  <span className="note-aide">Déjà vendus</span>
                  <strong>{destockage.quantiteVendue}</strong>
                </div>
              </div>
            </div>
            <h4>Nouveau prix</h4>
            <div className="ligne-prix-destockage">
              <ChampMontant value={prixSaisi} onChange={setPrixSaisi} />
              <span>{devise}</span>
            </div>
            <div className="raccourcis-destockage">
              {REDUCTIONS_RAPIDES.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={reduction === r ? "actif" : undefined}
                  onClick={() => setPrixSaisi(String(Math.round(destockage.prixNormal * (1 - r / 100))))}
                >
                  −{r} %
                </button>
              ))}
            </div>
            <h4>Jusqu'à quand ?</h4>
            <div className="raccourcis-destockage">
              {DUREES_RAPIDES.map((d) => {
                const valeur = d.jours === 0 ? "" : dansNJours(d.jours);
                return (
                  <button
                    key={d.label}
                    type="button"
                    className={dateFin === valeur ? "actif" : undefined}
                    onClick={() => setDateFin(valeur)}
                  >
                    {d.label}
                  </button>
                );
              })}
              <input type="date" value={dateFin} min={dansNJours(0)} onChange={(e) => setDateFin(e.target.value)} />
            </div>
            {valide && (
              <div className="resume-destockage">
                <div>
                  <span>Prix en caisse</span>
                  <strong>
                    <s className="prix-barre">{formaterMontant(destockage.prixNormal)}</s>
                    {formaterMontant(prix)} {devise} <span className="badge-destockage">−{reduction} %</span>
                  </strong>
                </div>
                <div>
                  <span>{marge < 0 ? "Perte par article" : "Marge par article"}</span>
                  <strong className={marge < 0 ? "montant-negatif" : "montant-positif"}>
                    {marge < 0 ? "−" : "+"}
                    {formaterMontant(Math.abs(marge))} {devise}
                  </strong>
                </div>
                <p className="note-aide">
                  Les {destockage.quantiteVendue} article(s) déjà vendu(s) gardent leur prix et restent dans le bilan.
                </p>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function OngletDestockage({ session }: { session: Session }) {
  const nomUtilisateur = useNomsUtilisateurs(session);
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const devise = useDevise();
  const [destockages, setDestockages] = useState<DestockageResume[]>([]);
  const [afficherForm, setAfficherForm] = useState(false);
  const [destockageAArreter, setDestockageAArreter] = useState<DestockageResume | null>(null);
  const [destockageAModifier, setDestockageAModifier] = useState<DestockageResume | null>(null);
  const [operationAArreter, setOperationAArreter] = useState<{ id: string; nom: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [filtreStatut, setFiltreStatut] = useState<"tous" | "en_cours" | "termines">("tous");

  async function rafraichir() {
    setDestockages(await listerDestockages(session.boutiqueId));
  }
  useEffect(() => {
    rafraichir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);

  const destockagesFiltres = destockages.filter(
    (d) => filtreStatut === "tous" || (filtreStatut === "en_cours") === (d.statut === "en_cours"),
  );
  const somme = (valeurs: number[]) => valeurs.reduce((t, v) => t + v, 0);
  const enCoursNombre = destockages.filter((d) => d.statut === "en_cours").length;
  const vendus = somme(destockagesFiltres.map((d) => d.quantiteVendue));
  const chiffreAffaires = somme(destockagesFiltres.map((d) => d.chiffreAffaires));
  const manqueAGagner = somme(destockagesFiltres.map((d) => d.manqueAGagner));
  const remise = (d: DestockageResume) =>
    d.prixNormal > 0 ? Math.round((1 - d.prixDestockage / d.prixNormal) * 100) : 0;

  async function confirmerArret() {
    if (!destockageAArreter) return;
    setEnCours(true);
    setErreur(null);
    try {
      await arreterDestockage(destockageAArreter.id);
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
      return;
    } finally {
      setEnCours(false);
    }
    setDestockageAArreter(null);
    rafraichir();
  }

  async function confirmerArretOperation() {
    if (!operationAArreter) return;
    setEnCours(true);
    setErreur(null);
    try {
      await arreterOperationDestockage(operationAArreter.id);
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
      return;
    } finally {
      setEnCours(false);
    }
    setOperationAArreter(null);
    rafraichir();
  }

  // Opérations (groupes nommés) ayant encore au moins un article en déstockage.
  const operationsEnCours = [
    ...destockages
      .filter((d) => d.operationId && d.statut === "en_cours")
      .reduce((parId, d) => {
        const op = parId.get(d.operationId!) ?? { id: d.operationId!, nom: d.operationNom ?? "", articles: 0 };
        op.articles += 1;
        return parId.set(d.operationId!, op);
      }, new Map<string, { id: string; nom: string; articles: number }>())
      .values(),
  ];

  return (
    <div className="liste-dettes-credits">
      <div className="tuiles-fiche">
        <div {...tuileFiltre(filtreStatut === "en_cours", () => setFiltreStatut(filtreStatut === "en_cours" ? "tous" : "en_cours"))}>
          <span className="sous-info">Déstockages en cours</span>
          <strong>{enCoursNombre}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Articles vendus</span>
          <strong>{formaterMontant(vendus)}</strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Chiffre d'affaires</span>
          <strong className="nowrap">
            {formaterMontant(chiffreAffaires)} {devise}
          </strong>
        </div>
        <div className="tuile-fiche">
          <span className="sous-info">Manque à gagner</span>
          <strong className="nowrap">
            {formaterMontant(manqueAGagner)} {devise}
          </strong>
        </div>
      </div>
      <div className="barre-actions barre-actions-avec-onglets">
        <select value={filtreStatut} onChange={(e) => setFiltreStatut(e.target.value as typeof filtreStatut)}>
          <option value="tous">Tous les déstockages</option>
          <option value="en_cours">En cours</option>
          <option value="termines">Terminés</option>
        </select>
        {peutGerer && (
          <span className="actions-ligne">
            <button type="button" className="bouton-ajouter-variante" onClick={() => setAfficherForm(true)}>
              + Mettre en déstockage
            </button>
          </span>
        )}
      </div>
      {erreur && <div className="message-erreur">{erreur}</div>}
      {afficherForm && (
        <div className="fond-modale" onClick={() => setAfficherForm(false)}>
          <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
            <FormulaireDestockage
              session={session}
              onAnnuler={() => setAfficherForm(false)}
              onCree={() => {
                setAfficherForm(false);
                rafraichir();
              }}
            />
          </div>
        </div>
      )}
      {operationAArreter && (
        <ModaleConfirmation
          titre="Arrêter toute l'opération ?"
          description={`Tous les articles de « ${operationAArreter.nom} » encore en déstockage reviendront à leur prix normal en caisse.`}
          labelConfirmer="Arrêter l'opération"
          dangereux
          enCours={enCours}
          onAnnuler={() => setOperationAArreter(null)}
          onConfirmer={confirmerArretOperation}
        />
      )}
      {operationsEnCours.length > 0 && (
        <div className="operations-destockage-en-cours">
          {operationsEnCours.map((op) => (
            <div key={op.id} className="operation-destockage">
              <span>
                <strong>{op.nom}</strong>{" "}
                <span className="sous-info">
                  · {op.articles} article{op.articles > 1 ? "s" : ""} en déstockage
                </span>
              </span>
              {peutGerer && (
                <button type="button" className="bouton-danger" onClick={() => setOperationAArreter(op)}>
                  Arrêter l'opération
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {destockageAModifier && (
        <ModaleModifierDestockage
          destockage={destockageAModifier}
          onAnnuler={() => setDestockageAModifier(null)}
          onModifie={() => {
            setDestockageAModifier(null);
            rafraichir();
          }}
        />
      )}
      {destockageAArreter && (
        <ModaleConfirmation
          titre="Arrêter ce déstockage ?"
          description={`${destockageAArreter.produitNom} reviendra à son prix normal en caisse.`}
          labelConfirmer="Arrêter le déstockage"
          dangereux
          enCours={enCours}
          onAnnuler={() => setDestockageAArreter(null)}
          onConfirmer={confirmerArret}
        />
      )}
      <div className="zone-tableau-scroll">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>Article</th>
              <th>Opération</th>
              <th>Prix</th>
              <th>Début</th>
              <th>Fin</th>
              <th>Statut</th>
              <th>Vendus</th>
              <th>Stock restant</th>
              <th>Lancé par</th>
              {peutGerer && <th />}
            </tr>
          </thead>
          <tbody>
            {destockagesFiltres.map((d) => (
              <tr key={d.id}>
                <td data-label="Article">
                  {d.produitNom} {d.reference && <span className="sous-info">({d.reference})</span>}
                </td>
                <td data-label="Opération">{d.operationNom ?? "—"}</td>
                <td data-label="Prix">
                  <span className="nowrap"><s className="prix-barre">{formaterMontant(d.prixNormal)}</s> {formaterMontant(d.prixDestockage)} {devise}</span>{" "}
                  {remise(d) > 0 && <span className="badge-destockage">-{remise(d)} %</span>}
                </td>
                <td data-label="Début">{new Date(d.dateCreation).toLocaleDateString("fr-FR")}</td>
                <td data-label="Fin">
                  {d.dateArret
                    ? new Date(d.dateArret).toLocaleDateString("fr-FR")
                    : d.dateFin
                      ? `Prévue le ${new Date(`${d.dateFin}T00:00:00`).toLocaleDateString("fr-FR")}`
                      : "—"}
                </td>
                <td data-label="Statut">
                  <span className={d.statut === "en_cours" ? "badge-destockage" : "badge-brouillon"}>
                    {libelleStatutDestockage(d.statut, d.motifFin)}
                  </span>
                </td>
                <td data-label="Vendus">{d.quantiteVendue}</td>
                <td data-label="Stock restant">{d.stockRestant}</td>
                <td data-label="Lancé par">{nomUtilisateur(d.utilisateurId)}</td>
                {peutGerer && (
                  <td data-label="">
                    {d.statut === "en_cours" && (
                      <span className="actions-ligne">
                        <button type="button" onClick={() => setDestockageAModifier(d)}>
                          Modifier
                        </button>
                        <button type="button" className="bouton-danger" onClick={() => setDestockageAArreter(d)}>
                          Arrêter
                        </button>
                      </span>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {destockagesFiltres.length === 0 && (
              <tr>
                <td colSpan={10} className="liste-vide">
                  {destockages.length === 0 ? "Aucun déstockage." : "Aucun déstockage pour ce filtre."}
                </td>
              </tr>
            )}
            {Array.from({ length: Math.max(0, 10 - Math.max(1, destockagesFiltres.length)) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                {peutGerer && <td>&nbsp;</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ModaleDestockage({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Déstockage" onFermer={onFermer} />
        <div className="modale-corps">
          <OngletDestockage session={session} />
        </div>
      </div>
    </div>
  );
}

// --- Historique : mouvements, pertes, déstockages, transferts, inventaires et dormants, filtrables (carte « Historique » de la page Stock) ---

const DUREES_GRAPHIQUE_DORMANTS = [
  { valeur: "30", label: "30 jours" },
  { valeur: "90", label: "3 mois" },
  { valeur: "365", label: "1 an" },
  { valeur: "tout", label: "Depuis le début" },
] as const;

/**
 * Évolution des produits dormants, en deux petits graphiques alignés sur les
 * mêmes dates (argent qui dort, nombre d'articles) — deux échelles différentes,
 * donc deux graphiques plutôt qu'un seul à double axe. Un point par jour jusqu'à
 * 3 mois affichés, puis un point par mois (dernier relevé du mois). Les relevés
 * reçus sont déjà filtrés par la période choisie en haut de l'Historique.
 */
function GraphiqueArgentQuiDort({ releves, devise }: { releves: ReleveDormants[]; devise: string }) {
  const [duree, setDuree] = useState<(typeof DUREES_GRAPHIQUE_DORMANTS)[number]["valeur"]>("tout");
  const [survol, setSurvol] = useState<number | null>(null);

  const limite = duree === "tout" ? null : jourLocal(new Date(Date.now() - (Number(duree) - 1) * 86_400_000));
  const retenus = limite ? releves.filter((r) => r.date >= limite) : releves;
  const etendueJours =
    retenus.length > 1
      ? (new Date(`${retenus[retenus.length - 1].date}T00:00:00`).getTime() - new Date(`${retenus[0].date}T00:00:00`).getTime()) /
        86_400_000
      : 0;
  const parMois = etendueJours > 92;
  const points = parMois
    ? [...retenus.reduce((m, r) => m.set(r.date.slice(0, 7), r), new Map<string, ReleveDormants>()).values()]
    : retenus;
  const libelle = (r: ReleveDormants) =>
    parMois
      ? new Date(`${r.date}T00:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
      : new Date(`${r.date}T00:00:00`).toLocaleDateString("fr-FR");

  const selecteur = (
    <div className="raccourcis-destockage">
      {DUREES_GRAPHIQUE_DORMANTS.map((d) => (
        <button
          key={d.valeur}
          type="button"
          className={duree === d.valeur ? "actif" : undefined}
          onClick={() => {
            setDuree(d.valeur);
            setSurvol(null);
          }}
        >
          {d.label}
        </button>
      ))}
    </div>
  );

  if (points.length < 2) {
    return (
      <>
        {selecteur}
        <p className="etat-vide-graphique-dormants">
          {releves.length === 0
            ? "Aucun relevé sur cette période : un relevé est pris chaque jour à l'ouverture de l'appli."
            : points.length === 1
              ? `Un seul relevé sur cette durée (${libelle(points[0])}) : ${formaterMontant(points[0].valeurImmobilisee)} ${devise}, ${points[0].nombreArticles} article(s). La courbe apparaîtra au fil des jours.`
              : "Aucun relevé sur cette durée."}
        </p>
      </>
    );
  }

  const indexActif = survol ?? points.length - 1;
  const actif = points[indexActif];
  const series = [
    {
      titre: "Argent qui dort",
      valeur: (r: ReleveDormants) => r.valeurImmobilisee,
      format: (v: number) => `${formaterMontant(v)} ${devise}`,
    },
    {
      titre: "Articles dormants",
      valeur: (r: ReleveDormants) => r.nombreArticles,
      format: (v: number) => `${v} article${v > 1 ? "s" : ""}`,
    },
  ];

  return (
    <div className="bloc-graphique-dormants">
      {selecteur}
      <div className="entete-graphique-dormants sous-info">
        <span>{libelle(actif)}</span>
        <strong>
          {formaterMontant(actif.valeurImmobilisee)} {devise}
        </strong>
        <span>
          · {actif.nombreArticles} article{actif.nombreArticles > 1 ? "s" : ""} dormant{actif.nombreArticles > 1 ? "s" : ""}
        </span>
      </div>
      {series.map((serie) => {
        const maximum = Math.max(1, ...points.map(serie.valeur));
        return (
          <div key={serie.titre} className="serie-graphique-dormants">
            <span className="titre-serie-graphique-dormants sous-info">
              {serie.titre} <span>(max. {serie.format(maximum)})</span>
            </span>
            <div className="graphique-dormants" onMouseLeave={() => setSurvol(null)}>
              {points.map((r, i) => (
                <div
                  key={r.date}
                  className={`colonne-graphique-dormants${i === indexActif ? " active" : ""}`}
                  onMouseEnter={() => setSurvol(i)}
                  title={`${libelle(r)} : ${serie.format(serie.valeur(r))}`}
                >
                  <span style={{ height: `${Math.max(2, (serie.valeur(r) / maximum) * 100)}%` }} />
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <div className="axe-graphique-dormants sous-info">
        <span>{libelle(points[0])}</span>
        <span>{parMois ? "un point par mois" : "un point par jour"}</span>
        <span>{libelle(points[points.length - 1])}</span>
      </div>
      <details className="details-releves-dormants">
        <summary>Voir les relevés en chiffres</summary>
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>{parMois ? "Mois" : "Jour"}</th>
              <th>Articles dormants</th>
              <th>Argent qui dort</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((r) => (
              <tr key={r.date}>
                <td data-label={parMois ? "Mois" : "Jour"}>{libelle(r)}</td>
                <td data-label="Articles dormants">{r.nombreArticles}</td>
                <td data-label="Argent qui dort">
                  {formaterMontant(r.valeurImmobilisee)} {devise}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

const LIBELLES_SORTIE_DORMANCE: Record<string, { label: string; classe: string }> = {
  revendu: { label: "Revendu", classe: "badge-recue" },
  perte: { label: "Perte", classe: "badge-rupture" },
  destockage: { label: "Déstockage", classe: "badge-destockage" },
};

/** Motif d'un mouvement sans le détail entre parenthèses (prix avant → après…),
 * qui reste lisible au survol. Ex. « Réception CMD-20260926-0001 (Prix achat…) ». */
function motifCourt(motif: string): string {
  const i = (motif ?? "").indexOf(" (");
  return i > 0 ? motif.slice(0, i) : (motif ?? "");
}

/** Quantité avec son sens : + pour une entrée, − pour une sortie (un ajustement est déjà signé). */
function quantiteSignee(m: MouvementResume): number {
  return m.type === "sortie" ? -m.quantite : m.quantite;
}

function formaterQuantite(quantite: number): string {
  return Math.abs(quantite).toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/\u202f|\u00a0/g, " ");
}

function dateHeure(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

function QuantiteMouvement({ m }: { m: MouvementResume }) {
  const q = quantiteSignee(m);
  return (
    <>
      <span className={q < 0 ? "quantite-sortie" : "quantite-entree"}>
        {q > 0 ? "+" : q < 0 ? "−" : ""}
        {formaterQuantite(q)}
      </span>
      {m.unite && <span className="sous-info"> {m.unite}</span>}
    </>
  );
}

/** Détail d'un mouvement sans document à ouvrir (perte, transfert, entrée de stock, saisie manuelle…). */
function ModaleDetailMouvement({
  mouvement: m,
  faitPar,
  peutVoirCout,
  devise,
  onFermer,
}: {
  mouvement: MouvementResume;
  faitPar: string;
  peutVoirCout: boolean;
  devise: string;
  onFermer: () => void;
}) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-confirmation modale-detail-mouvement" onClick={(e) => e.stopPropagation()}>
        <h3>
          {libelleTypeMouvement(m.type)} · {libelleOrigineMouvement(m.referenceType) || "Saisie manuelle"}
        </h3>
        <dl className="details-mouvement">
          <dt>Date</dt>
          <dd>{new Date(m.dateCreation).toLocaleString("fr-FR")}</dd>
          <dt>Article</dt>
          <dd>
            {m.produitNom}
            {m.reference && <span className="sous-info"> ({m.reference})</span>}
          </dd>
          <dt>Dépôt</dt>
          <dd>{m.depotNom}</dd>
          <dt>Quantité</dt>
          <dd>
            <QuantiteMouvement m={m} />
          </dd>
          {peutVoirCout && (
            <>
              <dt>Valeur</dt>
              <dd>
                ≈ {formaterMontant(Math.round(Math.abs(quantiteSignee(m)) * (m.prixAchat ?? 0)))} {devise}{" "}
                <span className="sous-info">(au coût moyen actuel)</span>
              </dd>
            </>
          )}
          <dt>Motif</dt>
          <dd>{m.motif || "—"}</dd>
          <dt>Fait par</dt>
          <dd>{faitPar}</dd>
        </dl>
        <div className="actions-formulaire">
          <button type="button" onClick={onFermer}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

type SectionHistorique = "mouvements" | "pertes" | "destockages" | "transferts" | "inventaires" | "dormants";

export function ModaleHistoriqueStock({
  session,
  sectionInitiale = "mouvements",
  mouvementsSeuls = false,
  onFermer,
}: {
  session: Session;
  sectionInitiale?: SectionHistorique;
  /** Carte « Mouvements » : sa propre fenêtre, sans le menu des autres rubriques. */
  mouvementsSeuls?: boolean;
  onFermer: () => void;
}) {
  const nomUtilisateur = useNomsUtilisateurs(session);
  const devise = useDevise();
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  // Comme la carte Produits dormants : montre des coûts, réservé à la gestion / aux rapports.
  const peutVoirDormants = peutGerer || !!session.permissions.voir_rapports_complets;
  const [section, setSection] = useState<SectionHistorique>(sectionInitiale);
  const [releves, setReleves] = useState<ReleveDormants[]>([]);
  const [sorties, setSorties] = useState<SortieDormance[]>([]);
  const [seuilDormance, setSeuilDormance] = useState(60);
  const [actionDormance, setActionDormance] = useState("");
  const [pertes, setPertes] = useState<PerteResume[]>([]);
  const [destockages, setDestockages] = useState<DestockageResume[]>([]);
  const [transferts, setTransferts] = useState<TransfertResume[]>([]);
  const [depots, setDepots] = useState<DepotResume[]>([]);

  const [periode, setPeriode] = useState<PeriodeHistorique>(mouvementsSeuls ? "30j" : "tout");
  const [debutPerso, setDebutPerso] = useState(jourLocal(new Date()));
  const [finPerso, setFinPerso] = useState(jourLocal(new Date()));
  const [motif, setMotif] = useState("");
  const [depot, setDepot] = useState("");
  const [statut, setStatut] = useState<"" | "en_cours" | "termine">("");
  const [operation, setOperation] = useState("");
  const [depotDepart, setDepotDepart] = useState("");
  const [depotArrivee, setDepotArrivee] = useState("");
  const [mouvements, setMouvements] = useState<MouvementResume[]>([]);
  const [typeMouvement, setTypeMouvement] = useState<"" | TypeMouvement>("");
  const [origine, setOrigine] = useState<"" | OrigineMouvement>("");
  const [depotMouvement, setDepotMouvement] = useState("");
  const [rechercheMouvement, setRechercheMouvement] = useState("");
  const [formMouvement, setFormMouvement] = useState(false);
  // Clic sur un mouvement : son document (vente, commande d'achat, inventaire) ou son détail.
  const [mouvementOuvert, setMouvementOuvert] = useState<MouvementResume | null>(null);
  const [fournisseursAchat, setFournisseursAchat] = useState<FournisseurResume[]>([]);
  const peutVoirCout = !!session.permissions.voir_benefices_achat;
  function ouvrirMouvement(m: MouvementResume) {
    if (m.referenceType.startsWith("stock.Inventaire") && m.referenceId) {
      setInventaireOuvertId(m.referenceId);
      return;
    }
    if (m.commandeId && fournisseursAchat.length === 0) listerFournisseurs(session.boutiqueId).then(setFournisseursAchat);
    setMouvementOuvert(m);
  }
  const [inventaires, setInventaires] = useState<InventaireResume[]>([]);
  const [depotInventaire, setDepotInventaire] = useState("");
  const [inventaireOuvertId, setInventaireOuvertId] = useState<string | null>(null);

  // Sans droit de gestion, on ne voit que les mouvements de son dépôt (comme l'ancienne carte Mouvements).
  const depotMouvements = peutGerer ? undefined : (session.depotId ?? undefined);
  // Toute la période choisie, sans plafond (bornes en jours locaux → instants ISO, fin exclue).
  async function rafraichirMouvements() {
    const b = bornesPeriode(periode, debutPerso, finPerso);
    const depuis = b && !b[0].startsWith("0000") ? new Date(`${b[0]}T00:00:00`).toISOString() : null;
    const jusqua =
      b && !b[1].startsWith("9999") ? new Date(new Date(`${b[1]}T00:00:00`).getTime() + 86400000).toISOString() : null;
    setMouvements(await listerMouvements(session.boutiqueId, depotMouvements, null, depuis, jusqua));
  }
  useEffect(() => {
    rafraichirMouvements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId, periode, debutPerso, finPerso]);
  useEffect(() => {
    listerInventaires(session.boutiqueId).then((tous) =>
      // Inventaires terminés seulement : ceux en cours restent dans la carte Inventaire.
      setInventaires(
        tous.filter((i) => i.statut === "valide" && (peutGerer || !session.depotNom || i.depotNom === session.depotNom)),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);
  const [rechercheTransfert, setRechercheTransfert] = useState("");

  useEffect(() => {
    Promise.all([
      listerPertes(session.boutiqueId),
      listerDestockages(session.boutiqueId),
      listerDepotsDetail(session.boutiqueId),
    ]).then(([toutesPertes, tousDestockages, listeDepots]) => {
      // Sans droit de gestion, on ne voit que les pertes de son dépôt (même règle que la carte Pertes).
      setPertes(
        peutGerer || !session.depotNom ? toutesPertes : toutesPertes.filter((p) => p.depotNom === session.depotNom),
      );
      setDestockages(tousDestockages);
      setDepots(listeDepots);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);

  // Transferts : toute la période choisie, sans plafond (comme les mouvements).
  useEffect(() => {
    const b = bornesPeriode(periode, debutPerso, finPerso);
    const depuis = b && !b[0].startsWith("0000") ? new Date(`${b[0]}T00:00:00`).toISOString() : null;
    const jusqua =
      b && !b[1].startsWith("9999") ? new Date(new Date(`${b[1]}T00:00:00`).getTime() + 86400000).toISOString() : null;
    listerTransferts(session.boutiqueId, null, depuis, jusqua).then((tousTransferts) =>
      // Même règle que la carte Transferts : sans droit de gestion, seulement ceux
      // qui touchent son dépôt (départ ou arrivée).
      setTransferts(
        peutGerer || !session.depotNom
          ? tousTransferts
          : tousTransferts.filter(
              (t) => t.depotSourceNom === session.depotNom || t.depotDestinationNom === session.depotNom,
            ),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId, periode, debutPerso, finPerso]);

  useEffect(() => {
    listerRelevesDormants(session.boutiqueId).then(setReleves);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);
  useEffect(() => {
    sortiesDormance(session.boutiqueId, seuilDormance).then(setSorties);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId, seuilDormance]);

  const bornes = bornesPeriode(periode, debutPerso, finPerso);
  const releveActuel = releves.length > 0 ? releves[releves.length - 1] : null;
  const evolutionDormance =
    releves.length > 1 ? releves[releves.length - 1].valeurImmobilisee - releves[0].valeurImmobilisee : null;
  const sortiesFiltrees = sorties.filter(
    (s) => dansPeriode(s.date, bornes) && (!actionDormance || s.action === actionDormance),
  );
  const pertesFiltrees = pertes.filter(
    (p) =>
      dansPeriode(p.dateCreation, bornes) && (!motif || p.motif === motif) && (!depot || p.depotNom === depot),
  );
  const destockagesFiltres = destockages.filter(
    (d) =>
      dansPeriode(d.dateCreation, bornes) &&
      (!statut || d.statut === statut) &&
      (!operation || (operation === "__seul" ? !d.operationId : d.operationId === operation)),
  );
  const rechercheT = rechercheTransfert.trim().toLowerCase();
  const transfertsFiltres = transferts.filter(
    (t) =>
      dansPeriode(t.dateCreation, bornes) &&
      (!depotDepart || t.depotSourceNom === depotDepart) &&
      (!depotArrivee || t.depotDestinationNom === depotArrivee) &&
      (!rechercheT ||
        t.produitNom.toLowerCase().includes(rechercheT) ||
        (t.reference ?? "").toLowerCase().includes(rechercheT)),
  );
  const rechercheM = rechercheMouvement.trim().toLowerCase();
  const mouvementsFiltres = mouvements.filter(
    (m) =>
      dansPeriode(m.dateCreation, bornes) &&
      (!typeMouvement || m.type === typeMouvement) &&
      (!origine || origineMouvement(m.referenceType) === origine) &&
      (!depotMouvement || m.depotNom === depotMouvement) &&
      (!rechercheM ||
        m.produitNom.toLowerCase().includes(rechercheM) ||
        (m.reference ?? "").toLowerCase().includes(rechercheM)),
  );
  // On compte les mouvements (additionner cartons, kg et pièces n'aurait pas de sens) ;
  // la valeur, elle, s'additionne : quantité × coût moyen actuel de l'article.
  const nombreEntrees = mouvementsFiltres.filter((m) => m.type === "entree").length;
  const nombreSorties = mouvementsFiltres.filter((m) => m.type === "sortie").length;
  const nombreAjustements = mouvementsFiltres.filter((m) => m.type === "ajustement").length;
  const valeurMouvement = (m: MouvementResume) => quantiteSignee(m) * (m.prixAchat ?? 0);
  const valeurEntrees = Math.round(
    mouvementsFiltres.filter((m) => m.type === "entree").reduce((t, m) => t + valeurMouvement(m), 0),
  );
  const valeurSorties = Math.round(
    mouvementsFiltres.filter((m) => m.type === "sortie").reduce((t, m) => t - valeurMouvement(m), 0),
  );
  const valeurSolde = Math.round(mouvementsFiltres.reduce((t, m) => t + valeurMouvement(m), 0));
  const colonnesExportMouvements: ColonneExport[] = [
    { cle: "date", libelle: "Date" },
    { cle: "article", libelle: "Article" },
    { cle: "depot", libelle: "Dépôt" },
    { cle: "type", libelle: "Type" },
    { cle: "origine", libelle: "Origine" },
    { cle: "quantite", libelle: "Quantité" },
    { cle: "unite", libelle: "Unité" },
    ...(peutVoirCout ? [{ cle: "valeur", libelle: `Valeur (${devise})` }] : []),
    { cle: "motif", libelle: "Motif" },
    { cle: "faitPar", libelle: "Fait par" },
  ];
  const lignesExportMouvements = mouvementsFiltres.map((m) => ({
    date: dateHeure(m.dateCreation),
    article: m.produitNom + (m.reference ? ` (${m.reference})` : ""),
    depot: m.depotNom,
    type: libelleTypeMouvement(m.type),
    origine: libelleOrigineMouvement(m.referenceType),
    quantite: quantiteSignee(m),
    unite: m.unite ?? "",
    valeur: Math.round(valeurMouvement(m)),
    motif: m.motif,
    faitPar: nomUtilisateur(m.utilisateurId),
  }));
  const inventairesFiltres = inventaires.filter(
    (i) =>
      dansPeriode(i.dateValidation ?? i.dateCreation, bornes) && (!depotInventaire || i.depotNom === depotInventaire),
  );
  const operations = [
    ...new Map(destockages.filter((d) => d.operationId).map((d) => [d.operationId!, d.operationNom ?? ""])),
  ];

  const filtrePeriode = (
    <FiltrePeriodeHistorique
      periode={periode}
      setPeriode={setPeriode}
      debutPerso={debutPerso}
      setDebutPerso={setDebutPerso}
      finPerso={finPerso}
      setFinPerso={setFinPerso}
    />
  );

  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre={mouvementsSeuls ? "Mouvements" : "Historique"} onFermer={onFermer} />
        {formMouvement && (
          <div className="fond-modale" onClick={() => setFormMouvement(false)}>
            <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
              <FormulaireMouvementGroupe
                session={session}
                depots={depots}
                onAnnuler={() => setFormMouvement(false)}
                onCree={() => {
                  setFormMouvement(false);
                  rafraichirMouvements();
                }}
              />
            </div>
          </div>
        )}
        {inventaireOuvertId && (
          <div className="fond-modale" onClick={() => setInventaireOuvertId(null)}>
            <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
              <DetailInventaire
                inventaireId={inventaireOuvertId}
                session={session}
                onRetour={() => setInventaireOuvertId(null)}
              />
            </div>
          </div>
        )}
        {mouvementOuvert && mouvementOuvert.referenceType.startsWith("ventes.Vente") && mouvementOuvert.referenceId ? (
          <div className="fond-modale" onClick={() => setMouvementOuvert(null)}>
            <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
              <DetailVente venteId={mouvementOuvert.referenceId} session={session} onRetour={() => setMouvementOuvert(null)} />
            </div>
          </div>
        ) : mouvementOuvert?.commandeId ? (
          <div className="fond-modale" onClick={() => setMouvementOuvert(null)}>
            <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
              <DetailCommande
                commandeId={mouvementOuvert.commandeId}
                session={session}
                fournisseurs={fournisseursAchat}
                onRetour={() => setMouvementOuvert(null)}
              />
            </div>
          </div>
        ) : mouvementOuvert ? (
          <ModaleDetailMouvement
            mouvement={mouvementOuvert}
            faitPar={nomUtilisateur(mouvementOuvert.utilisateurId)}
            peutVoirCout={peutVoirCout}
            devise={devise}
            onFermer={() => setMouvementOuvert(null)}
          />
        ) : null}
        <div className="modale-avec-menu">
          {!mouvementsSeuls && (
            <nav className="menu-modale">
              <button
                type="button"
                className={section === "mouvements" ? "actif" : ""}
                onClick={() => setSection("mouvements")}
              >
                <span className="icone-menu-modale"><Icone nom="synchroniser" /></span>
                Tous les mouvements
                <span className="compteur-menu-modale">{mouvementsFiltres.length}</span>
              </button>
              <button
                type="button"
                className={section === "pertes" ? "actif" : ""}
                onClick={() => setSection("pertes")}
              >
                <span className="icone-menu-modale"><Icone nom="supprimer" /></span>
                Pertes
                <span className="compteur-menu-modale">{pertesFiltrees.length}</span>
              </button>
              <button
                type="button"
                className={section === "destockages" ? "actif" : ""}
                onClick={() => setSection("destockages")}
              >
                <span className="icone-menu-modale"><Icone nom="articles" /></span>
                Déstockages
                <span className="compteur-menu-modale">{destockagesFiltres.length}</span>
              </button>
              <button
                type="button"
                className={section === "transferts" ? "actif" : ""}
                onClick={() => setSection("transferts")}
              >
                <span className="icone-menu-modale"><Icone nom="transferer" /></span>
                Transferts
                <span className="compteur-menu-modale">{transfertsFiltres.length}</span>
              </button>
              <button
                type="button"
                className={section === "inventaires" ? "actif" : ""}
                onClick={() => setSection("inventaires")}
              >
                <span className="icone-menu-modale"><Icone nom="commande" /></span>
                Inventaires
                <span className="compteur-menu-modale">{inventairesFiltres.length}</span>
              </button>
              {peutVoirDormants && (
                <button
                  type="button"
                  className={section === "dormants" ? "actif" : ""}
                  onClick={() => setSection("dormants")}
                >
                  <span className="icone-menu-modale"><Icone nom="dormant" /></span>
                  Dormants
                  <span className="compteur-menu-modale">{sortiesFiltrees.length}</span>
                </button>
              )}
            </nav>
          )}
          <div className="modale-corps">
            {section === "mouvements" ? (
              <>
                <div className="tuiles-fiche">
                  <div {...tuileFiltre(!typeMouvement, () => setTypeMouvement(""))}>
                    <span className="sous-info">Mouvements</span>
                    <strong>{mouvementsFiltres.length}</strong>
                  </div>
                  <div {...tuileFiltre(typeMouvement === "entree", () => setTypeMouvement(typeMouvement === "entree" ? "" : "entree"))}>
                    <span className="sous-info">Entrées</span>
                    <strong>{nombreEntrees}</strong>
                    {peutVoirCout && <span className="sous-info">≈ {formaterMontant(valeurEntrees)} {devise}</span>}
                  </div>
                  <div {...tuileFiltre(typeMouvement === "sortie", () => setTypeMouvement(typeMouvement === "sortie" ? "" : "sortie"))}>
                    <span className="sous-info">Sorties</span>
                    <strong>{nombreSorties}</strong>
                    {peutVoirCout && <span className="sous-info">≈ {formaterMontant(valeurSorties)} {devise}</span>}
                  </div>
                  {peutVoirCout ? (
                    <div
                      className={`tuile-fiche${valeurSolde < 0 ? " tuile-fiche--alerte" : ""}`}
                      title="Entrées − sorties (ajustements compris), au coût moyen actuel de chaque article"
                    >
                      <span className="sous-info">Solde en valeur</span>
                      <strong>
                        {valeurSolde > 0 ? "+" : valeurSolde < 0 ? "−" : ""}
                        {formaterMontant(Math.abs(valeurSolde))} {devise}
                      </strong>
                    </div>
                  ) : (
                    <div {...tuileFiltre(typeMouvement === "ajustement", () => setTypeMouvement(typeMouvement === "ajustement" ? "" : "ajustement"))}>
                      <span className="sous-info">Ajustements</span>
                      <strong>{nombreAjustements}</strong>
                    </div>
                  )}
                </div>
                <div className="barre-actions barre-filtres-historique">
                  {filtrePeriode}
                  <select value={typeMouvement} onChange={(e) => setTypeMouvement(e.target.value as typeof typeMouvement)}>
                    <option value="">Tous les types</option>
                    <option value="entree">Entrées</option>
                    <option value="sortie">Sorties</option>
                    <option value="ajustement">Ajustements</option>
                  </select>
                  <select value={origine} onChange={(e) => setOrigine(e.target.value as typeof origine)}>
                    <option value="">Toutes les origines</option>
                    {ORIGINES_MOUVEMENT.map((o) => (
                      <option key={o.valeur} value={o.valeur}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {peutGerer
                    ? depots.length > 1 && (
                    <select value={depotMouvement} onChange={(e) => setDepotMouvement(e.target.value)}>
                      <option value="">Tous les dépôts</option>
                      {depots.map((d) => (
                        <option key={d.id} value={d.nom}>
                          {d.nom}
                        </option>
                      ))}
                    </select>
                  )
                    : session.depotNom && <span className="depot-fixe">{session.depotNom}</span>}
                  <input
                    type="search"
                    className="champ-recherche-mouvements"
                    placeholder="Rechercher un article (nom ou référence)…"
                    value={rechercheMouvement}
                    onChange={(e) => setRechercheMouvement(e.target.value)}
                  />
                  <BoutonsExport
                    titre="Mouvements de stock"
                    colonnes={colonnesExportMouvements}
                    lignes={lignesExportMouvements}
                    compact
                  />
                  {peutGerer && (
                    <button type="button" className="bouton-ajouter-variante" onClick={() => setFormMouvement(true)}>
                      + Nouveau mouvement
                    </button>
                  )}
                </div>
                <div className="zone-tableau-scroll">
                  <table className="tableau-catalogue carte-mobile">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Désignation</th>
                        <th>Dépôt</th>
                        <th>Type</th>
                        <th>Origine</th>
                        <th>Quantité</th>
                        <th>Motif</th>
                        <th>Fait par</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mouvementsFiltres.map((m) => (
                        <tr key={m.id} className="ligne-cliquable" title="Cliquer pour voir le détail" onClick={() => ouvrirMouvement(m)}>
                          <td data-label="Date" className="nowrap">{dateHeure(m.dateCreation)}</td>
                          <td data-label="Désignation">{m.produitNom} {m.reference && <span className="sous-info">({m.reference})</span>}</td>
                          <td data-label="Dépôt">{m.depotNom}</td>
                          <td data-label="Type">{libelleTypeMouvement(m.type)}</td>
                          <td data-label="Origine">{libelleOrigineMouvement(m.referenceType)}</td>
                          <td data-label="Quantité" className="nowrap">
                            <QuantiteMouvement m={m} />
                          </td>
                          <td data-label="Motif" title={m.motif || undefined}>
                            {motifCourt(m.motif)}
                          </td>
                          <td data-label="Fait par">{nomUtilisateur(m.utilisateurId)}</td>
                        </tr>
                      ))}
                      {mouvementsFiltres.length === 0 && (
                        <tr>
                          <td colSpan={8} className="liste-vide">
                            Aucun mouvement pour ces filtres.
                          </td>
                        </tr>
                      )}
                      {Array.from({ length: Math.max(0, 10 - Math.max(1, mouvementsFiltres.length)) }).map((_, i) => (
                        <tr key={`vide-${i}`} className="ligne-groupe-vide">
                          <td>&nbsp;</td>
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
                {mouvementsFiltres.length > 0 && (
                  <div className="totaux">
                    <div>
                      {mouvementsFiltres.length} mouvement{mouvementsFiltres.length > 1 ? "s" : ""} · {nombreEntrees} entrée
                      {nombreEntrees > 1 ? "s" : ""} · {nombreSorties} sortie{nombreSorties > 1 ? "s" : ""}
                      {nombreAjustements > 0 && ` · ${nombreAjustements} ajustement${nombreAjustements > 1 ? "s" : ""}`}
                    </div>
                    {peutVoirCout && (
                      <div className="total-net">
                        Solde en valeur : {valeurSolde > 0 ? "+" : valeurSolde < 0 ? "−" : ""}
                        {formaterMontant(Math.abs(valeurSolde))} {devise}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : section === "inventaires" ? (
              <>
                <div className="barre-actions barre-filtres-historique">
                  {filtrePeriode}
                  {depots.length > 1 && (
                    <select value={depotInventaire} onChange={(e) => setDepotInventaire(e.target.value)}>
                      <option value="">Tous les dépôts</option>
                      {depots.map((d) => (
                        <option key={d.id} value={d.nom}>
                          {d.nom}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <p className="note-aide">
                  Inventaires validés. Cliquez sur une ligne pour voir le détail article par article. Les inventaires en
                  cours restent dans la carte Inventaire.
                </p>
                <div className="zone-tableau-scroll">
                  <table className="tableau-catalogue carte-mobile">
                    <thead>
                      <tr>
                        <th>Validé le</th>
                        <th>Dépôt</th>
                        <th>Articles comptés</th>
                        <th>En plus</th>
                        <th>En moins</th>
                        <th>Valeur de l'écart</th>
                        <th>Fait par</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventairesFiltres.map((i) => (
                        <tr key={i.id} onClick={() => setInventaireOuvertId(i.id)} title="Voir le détail">
                          <td data-label="Validé le">{new Date(i.dateValidation ?? i.dateCreation).toLocaleString("fr-FR")}</td>
                          <td data-label="Dépôt">{i.depotNom}</td>
                          <td data-label="Articles comptés">{i.nombreArticles}</td>
                          <td data-label="En plus">{i.ecartsPlus}</td>
                          <td data-label="En moins">{i.ecartsMoins}</td>
                          <td data-label="Valeur de l'écart">{i.ecartValeur > 0 ? "+" : ""}{formaterMontant(i.ecartValeur)} {devise}</td>
                          <td data-label="Fait par">{nomUtilisateur(i.utilisateurId)}</td>
                        </tr>
                      ))}
                      {inventairesFiltres.length === 0 && (
                        <tr>
                          <td colSpan={7} className="liste-vide">
                            Aucun inventaire validé pour ces filtres.
                          </td>
                        </tr>
                      )}
                      {Array.from({ length: Math.max(0, 10 - Math.max(1, inventairesFiltres.length)) }).map((_, i) => (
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
                {inventairesFiltres.length > 0 && (
                  <div className="totaux">
                    <div>
                      {inventairesFiltres.length} inventaire{inventairesFiltres.length > 1 ? "s" : ""} ·{" "}
                      {inventairesFiltres.reduce((t, i) => t + i.ecartsMoins, 0)} article(s) en moins
                    </div>
                    <div className="total-net">
                      Valeur totale des écarts :{" "}
                      {inventairesFiltres.reduce((t, i) => t + i.ecartValeur, 0) > 0 ? "+" : ""}
                      {formaterMontant(inventairesFiltres.reduce((t, i) => t + i.ecartValeur, 0))} {devise}
                    </div>
                  </div>
                )}
              </>
            ) : section === "pertes" ? (
              <>
                <div className="barre-actions barre-filtres-historique">
                  {filtrePeriode}
                  <select value={motif} onChange={(e) => setMotif(e.target.value)}>
                    <option value="">Tous les motifs</option>
                    {MOTIFS_PERTE.map((m) => (
                      <option key={m.valeur} value={m.valeur}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  {depots.length > 1 && (
                    <select value={depot} onChange={(e) => setDepot(e.target.value)}>
                      <option value="">Tous les dépôts</option>
                      {depots.map((d) => (
                        <option key={d.id} value={d.nom}>
                          {d.nom}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="zone-tableau-scroll">
                  <table className="tableau-catalogue carte-mobile">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Désignation</th>
                        <th>Dépôt</th>
                        <th>Motif</th>
                        <th>Quantité</th>
                        <th>Valeur perdue</th>
                        <th>Déclaré par</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pertesFiltrees.map((p) => (
                        <tr key={p.id} className={p.annulee ? "ligne-annulee" : undefined}>
                          <td data-label="Date">{new Date(p.dateCreation).toLocaleString("fr-FR")}</td>
                          <td data-label="Désignation">
                            {p.produitNom} {p.reference && <span className="sous-info">({p.reference})</span>}
                          </td>
                          <td data-label="Dépôt">{p.depotNom}</td>
                          <td data-label="Motif">
                            {libelleMotifPerte(p.motif)}{" "}
                            {p.annulee && <span className="badge-brouillon">Annulée</span>}
                            {p.detail && <span className="sous-info"> — {p.detail}</span>}
                          </td>
                          <td data-label="Quantité">{p.quantite}</td>
                          <td data-label="Valeur perdue">
                            {formaterMontant(p.valeur)} {devise}
                          </td>
                          <td data-label="Déclaré par">{nomUtilisateur(p.utilisateurId)}</td>
                        </tr>
                      ))}
                      {pertesFiltrees.length === 0 && (
                        <tr>
                          <td colSpan={7} className="liste-vide">
                            Aucune perte pour ces filtres.
                          </td>
                        </tr>
                      )}
                      {Array.from({ length: Math.max(0, 10 - Math.max(1, pertesFiltrees.length)) }).map((_, i) => (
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
                {pertesFiltrees.length > 0 && (
                  <div className="totaux">
                    <div>
                      {pertesFiltrees.length} perte{pertesFiltrees.length > 1 ? "s" : ""} ·{" "}
                      {pertesFiltrees.filter((p) => !p.annulee).reduce((somme, p) => somme + p.quantite, 0)} article(s)
                    </div>
                    <div className="total-net">
                      Valeur perdue :{" "}
                      {formaterMontant(pertesFiltrees.filter((p) => !p.annulee).reduce((somme, p) => somme + p.valeur, 0))}{" "}
                      {devise}
                    </div>
                  </div>
                )}
              </>
            ) : section === "transferts" ? (
              <>
                <div className="barre-actions barre-filtres-historique">
                  {filtrePeriode}
                  {depots.length > 1 && (
                    <>
                      <select value={depotDepart} onChange={(e) => setDepotDepart(e.target.value)}>
                        <option value="">Départ : tous les dépôts</option>
                        {depots.map((d) => (
                          <option key={d.id} value={d.nom}>
                            De {d.nom}
                          </option>
                        ))}
                      </select>
                      <select value={depotArrivee} onChange={(e) => setDepotArrivee(e.target.value)}>
                        <option value="">Arrivée : tous les dépôts</option>
                        {depots.map((d) => (
                          <option key={d.id} value={d.nom}>
                            Vers {d.nom}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                  <input
                    type="search"
                    placeholder="Rechercher un article…"
                    value={rechercheTransfert}
                    onChange={(e) => setRechercheTransfert(e.target.value)}
                  />
                </div>
                <div className="zone-tableau-scroll">
                  <table className="tableau-catalogue carte-mobile">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Désignation</th>
                        <th>De</th>
                        <th>Vers</th>
                        <th>Quantité</th>
                        <th>Fait par</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transfertsFiltres.map((t) => (
                        <tr key={t.id}>
                          <td data-label="Date">{new Date(t.dateCreation).toLocaleString("fr-FR")}</td>
                          <td data-label="Désignation">{t.produitNom} {t.reference && <span className="sous-info">({t.reference})</span>}</td>
                          <td data-label="De">{t.depotSourceNom}</td>
                          <td data-label="Vers">{t.depotDestinationNom}</td>
                          <td data-label="Quantité">{t.quantite}</td>
                          <td data-label="Fait par">{nomUtilisateur(t.utilisateurId)}</td>
                        </tr>
                      ))}
                      {transfertsFiltres.length === 0 && (
                        <tr>
                          <td colSpan={6} className="liste-vide">
                            Aucun transfert pour ces filtres.
                          </td>
                        </tr>
                      )}
                      {Array.from({ length: Math.max(0, 10 - Math.max(1, transfertsFiltres.length)) }).map((_, i) => (
                        <tr key={`vide-${i}`} className="ligne-groupe-vide">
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
                {transfertsFiltres.length > 0 && (
                  <div className="totaux">
                    <div>
                      {transfertsFiltres.length} transfert{transfertsFiltres.length > 1 ? "s" : ""}
                    </div>
                    <div className="total-net">
                      Quantité déplacée : {transfertsFiltres.reduce((somme, t) => somme + t.quantite, 0)}
                    </div>
                  </div>
                )}
              </>
            ) : section === "dormants" ? (
              <div className="section-dormants">
                <div className="barre-actions barre-filtres-historique">
                  {filtrePeriode}
                  <label className="case-a-cocher">
                    Sans vente depuis
                    <select value={seuilDormance} onChange={(e) => setSeuilDormance(Number(e.target.value))}>
                      {[30, 60, 90, 180].map((j) => (
                        <option key={j} value={j}>
                          {j} jours
                        </option>
                      ))}
                    </select>
                  </label>
                  <select value={actionDormance} onChange={(e) => setActionDormance(e.target.value)}>
                    <option value="">Toutes les actions</option>
                    <option value="revendu">Revendus</option>
                    <option value="perte">Pertes</option>
                    <option value="destockage">Déstockages</option>
                  </select>
                </div>
                <div className="tuiles-dormance">
                  <div className="tuile-dormance tuile-dormance--dort">
                    <span className="tuile-dormance-libelle">Argent qui dort</span>
                    <strong>
                      {releveActuel ? `${formaterMontant(releveActuel.valeurImmobilisee)} ${devise}` : "—"}
                    </strong>
                    <span className="sous-info">
                      {releveActuel
                        ? `${releveActuel.nombreArticles} article${releveActuel.nombreArticles > 1 ? "s" : ""} sans vente depuis 60 jours`
                        : "Pas encore de relevé"}
                    </span>
                    {evolutionDormance !== null && evolutionDormance !== 0 && (
                      <span className={evolutionDormance < 0 ? "evolution-dormance baisse" : "evolution-dormance hausse"}>
                        {evolutionDormance < 0 ? "▼" : "▲"} {formaterMontant(Math.abs(evolutionDormance))} {devise} depuis le{" "}
                        {new Date(`${releves[0].date}T00:00:00`).toLocaleDateString("fr-FR")}
                      </span>
                    )}
                  </div>
                  {(
                    [
                      ["revendu", "Revendus", "encaissés"],
                      ["destockage", "Mis en déstockage", "récupérés"],
                      ["perte", "Déclarés en perte", "perdus"],
                    ] as const
                  ).map(([action, libelle, suffixe]) => {
                    const lignes = sortiesFiltrees.filter((s) => s.action === action);
                    return (
                      <button
                        key={action}
                        type="button"
                        className={`tuile-dormance${actionDormance === action ? " active" : ""}`}
                        onClick={() => setActionDormance(actionDormance === action ? "" : action)}
                        title="Filtrer le tableau sur cette action"
                      >
                        <span className="tuile-dormance-libelle">{libelle}</span>
                        <strong>{lignes.length}</strong>
                        <span className="sous-info">
                          {formaterMontant(lignes.reduce((somme, s) => somme + s.montant, 0))} {devise} {suffixe}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <section className="carte-historique-dormants">
                  <h4>
                    Évolution des produits dormants{" "}
                    <span className="sous-info">(sans vente depuis 60 jours, relevé chaque jour)</span>
                  </h4>
                  <GraphiqueArgentQuiDort
                    releves={releves.filter((r) => dansPeriode(`${r.date}T12:00:00`, bornes))}
                    devise={devise}
                  />
                </section>

                <section className="carte-historique-dormants carte-historique-dormants--tableau">
                  <h4>
                    Ce qu'on en a fait{" "}
                    <span className="sous-info">(articles restés {seuilDormance} jours ou plus sans vente)</span>
                  </h4>
                <div className="zone-tableau-scroll">
                  <table className="tableau-catalogue carte-mobile">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Article</th>
                        <th>Sans vente depuis</th>
                        <th>Action</th>
                        <th>Détail</th>
                        <th>Quantité</th>
                        <th>Montant</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortiesFiltrees.map((s) => (
                        <tr key={s.id}>
                          <td data-label="Date">{new Date(s.date).toLocaleDateString("fr-FR")}</td>
                          <td data-label="Article">
                            {s.produitNom} {s.reference && <span className="sous-info">({s.reference})</span>}
                          </td>
                          <td data-label="Sans vente depuis">{s.joursSansVente} jours</td>
                          <td data-label="Action">
                            <span className={LIBELLES_SORTIE_DORMANCE[s.action].classe}>
                              {LIBELLES_SORTIE_DORMANCE[s.action].label}
                            </span>
                          </td>
                          <td data-label="Détail">
                            {s.action === "perte"
                              ? `${libelleMotifPerte(s.motif)}${s.detail ? ` — ${s.detail}` : ""}`
                              : s.action === "destockage"
                                ? `${s.detail} · ${libelleStatutDestockage(s.motif === "en_cours" ? "en_cours" : "termine", s.motif)}`
                                : s.detail}
                          </td>
                          <td data-label="Quantité">{s.quantite}</td>
                          <td data-label="Montant">
                            {formaterMontant(s.montant)} {devise}
                          </td>
                        </tr>
                      ))}
                      {sortiesFiltrees.length === 0 && (
                        <tr>
                          <td colSpan={7} className="liste-vide">
                            Aucun article resté {seuilDormance} jours sans vente n'a encore été revendu, perdu ou déstocké.
                          </td>
                        </tr>
                      )}
                      {Array.from({ length: Math.max(0, 10 - Math.max(1, sortiesFiltrees.length)) }).map((_, i) => (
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
                </section>
              </div>
            ) : (
              <>
                <div className="barre-actions barre-filtres-historique">
                  {filtrePeriode}
                  <select value={statut} onChange={(e) => setStatut(e.target.value as typeof statut)}>
                    <option value="">Tous les statuts</option>
                    <option value="en_cours">En cours</option>
                    <option value="termine">Terminés</option>
                  </select>
                  {operations.length > 0 && (
                    <select value={operation} onChange={(e) => setOperation(e.target.value)}>
                      <option value="">Toutes les opérations</option>
                      {operations.map(([id, nom]) => (
                        <option key={id} value={id}>
                          {nom}
                        </option>
                      ))}
                      <option value="__seul">Articles déstockés seuls</option>
                    </select>
                  )}
                </div>
                <div className="zone-tableau-scroll">
                  <table className="tableau-catalogue carte-mobile">
                    <thead>
                      <tr>
                        <th>Début</th>
                        <th>Article</th>
                        <th>Opération</th>
                        <th>Prix</th>
                        <th>Fin</th>
                        <th>Statut</th>
                        <th>Vendus</th>
                        <th>Argent récupéré</th>
                        <th>Lancé par</th>
                      </tr>
                    </thead>
                    <tbody>
                      {destockagesFiltres.map((d) => (
                        <tr key={d.id}>
                          <td data-label="Début">{new Date(d.dateCreation).toLocaleDateString("fr-FR")}</td>
                          <td data-label="Article">
                            {d.produitNom} {d.reference && <span className="sous-info">({d.reference})</span>}
                          </td>
                          <td data-label="Opération">{d.operationNom ?? "—"}</td>
                          <td data-label="Prix">
                            <s className="prix-barre">{formaterMontant(d.prixNormal)}</s>
                            {formaterMontant(d.prixDestockage)}
                          </td>
                          <td data-label="Fin">
                            {d.dateArret
                              ? new Date(d.dateArret).toLocaleDateString("fr-FR")
                              : d.dateFin
                                ? `Prévue le ${new Date(`${d.dateFin}T00:00:00`).toLocaleDateString("fr-FR")}`
                                : "—"}
                          </td>
                          <td data-label="Statut">
                            <span className={d.statut === "en_cours" ? "badge-destockage" : "badge-brouillon"}>
                              {libelleStatutDestockage(d.statut, d.motifFin)}
                            </span>
                          </td>
                          <td data-label="Vendus">{d.quantiteVendue}</td>
                          <td data-label="Argent récupéré">
                            {formaterMontant(d.chiffreAffaires)} {devise}
                          </td>
                          <td data-label="Lancé par">{nomUtilisateur(d.utilisateurId)}</td>
                        </tr>
                      ))}
                      {destockagesFiltres.length === 0 && (
                        <tr>
                          <td colSpan={9} className="liste-vide">
                            Aucun déstockage pour ces filtres.
                          </td>
                        </tr>
                      )}
                      {Array.from({ length: Math.max(0, 10 - Math.max(1, destockagesFiltres.length)) }).map((_, i) => (
                        <tr key={`vide-${i}`} className="ligne-groupe-vide">
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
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
                {destockagesFiltres.length > 0 && (
                  <div className="totaux">
                    <div>
                      {destockagesFiltres.length} déstockage{destockagesFiltres.length > 1 ? "s" : ""} ·{" "}
                      {destockagesFiltres.reduce((somme, d) => somme + d.quantiteVendue, 0)} article(s) vendu(s)
                    </div>
                    <div className="total-net">
                      Argent récupéré :{" "}
                      {formaterMontant(destockagesFiltres.reduce((somme, d) => somme + d.chiffreAffaires, 0))} {devise}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ModaleTransferts({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Transferts" onFermer={onFermer} />
        <div className="modale-corps">
          <OngletTransferts session={session} />
        </div>
      </div>
    </div>
  );
}

function ModaleInventaire({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Inventaire" onFermer={onFermer} />
        <div className="modale-corps">
          <OngletInventaire session={session} />
        </div>
      </div>
    </div>
  );
}

export default function Stock({
  session,
  filtreRuptureInitial,
  lignesEntreeInitiales,
  onCommander,
}: {
  session: Session;
  filtreRuptureInitial?: boolean;
  lignesEntreeInitiales?: LigneAchatInitiale[];
  onCommander?: (lignes: LigneAchatInitiale[]) => void;
}) {
  const [sectionOuverte, setSectionOuverte] = useState<Section | null>(filtreRuptureInitial ? "stock" : null);
  const [entreeGroupeeActive, setEntreeGroupeeActive] = useState(false);

  // Raccourci "Commander" sur une rupture, boutique sans fournisseur : ouvre
  // directement l'entrée de stock groupée. Ne pas vider lignesEntreeInitiales
  // ici (à la charge de Shell, en quittant la page) — sinon React regrouperait
  // les deux mises à jour et l'écran s'ouvrirait déjà vide.
  useEffect(() => {
    if (lignesEntreeInitiales && lignesEntreeInitiales.length > 0) setEntreeGroupeeActive(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lignesEntreeInitiales]);

  if (entreeGroupeeActive) {
    return (
      <div className="page-produits">
        <EntreeGroupeeDepuisSelection
          session={session}
          lignes={lignesEntreeInitiales ?? []}
          onAnnuler={() => setEntreeGroupeeActive(false)}
          onCreee={() => setEntreeGroupeeActive(false)}
        />
      </div>
    );
  }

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
        {SECTIONS.filter(
          // Produits dormants : montre des coûts d'achat, réservé à la gestion du stock / aux rapports.
          (s) =>
            (s.cle === "detailler" || s.cle === "entree" ? !!session.permissions.gerer_produits_stock_achats : true) &&
            (s.cle !== "dormants" ||
            !!session.permissions.gerer_produits_stock_achats ||
            !!session.permissions.voir_rapports_complets),
        ).map((s) => (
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
      {sectionOuverte === "stock" && (
        <ModaleStockNiveau
          session={session}
          filtreRuptureInitial={filtreRuptureInitial}
          onCommander={onCommander}
          onFermer={() => setSectionOuverte(null)}
        />
      )}
      {sectionOuverte === "entree" && (
        <ModaleEntreeStock session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "mouvements" && (
        <ModaleHistoriqueStock
          session={session}
          sectionInitiale="mouvements"
          mouvementsSeuls
          onFermer={() => setSectionOuverte(null)}
        />
      )}
      {sectionOuverte === "transferts" && (
        <ModaleTransferts session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "dormants" && (
        <ModaleProduitsDormants session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "historique" && (
        <ModaleHistoriqueStock session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "destockage" && (
        <ModaleDestockage session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "detailler" && (
        <ModaleDetaillerRegrouper session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "pertes" && (
        <ModalePertes session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "inventaire" && (
        <ModaleInventaire session={session} onFermer={() => setSectionOuverte(null)} />
      )}
    </div>
  );
}
