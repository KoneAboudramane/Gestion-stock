/** Caisse > Ajouter des articles : affichage « Photos », une carte par article
 * (l'affichage « Liste » reste dans Caisse.tsx). Fichier identique dans
 * client-electron et client-web. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import Icone from "./Icone";

export type AffichageArticles = "liste" | "photos";

const CLE_AFFICHAGE = "gs_caisse_affichage_articles";
const SANS_CATEGORIE = "Sans catégorie";

/** Affichage choisi sur cet appareil ; la liste par défaut. */
export function lireAffichageArticles(): AffichageArticles {
  try {
    return localStorage.getItem(CLE_AFFICHAGE) === "photos" ? "photos" : "liste";
  } catch {
    return "liste";
  }
}

export function retenirAffichageArticles(affichage: AffichageArticles): void {
  try {
    localStorage.setItem(CLE_AFFICHAGE, affichage);
  } catch {
    // Stockage indisponible : le choix vaut seulement pour cette fois.
  }
}

export function BasculeAffichageArticles({
  affichage,
  onChange,
}: {
  affichage: AffichageArticles;
  onChange: (affichage: AffichageArticles) => void;
}) {
  return (
    <div className="bascule-vue bascule-affichage-articles" role="group" aria-label="Affichage des articles">
      <button type="button" className={affichage === "liste" ? "actif" : ""} aria-pressed={affichage === "liste"} onClick={() => onChange("liste")}>
        <Icone nom="liste" /> Liste
      </button>
      <button type="button" className={affichage === "photos" ? "actif" : ""} aria-pressed={affichage === "photos"} onClick={() => onChange("photos")}>
        <Icone nom="photo" /> Photos
      </button>
    </div>
  );
}

interface ArticleGrille {
  id: string;
  produitId: string;
  produitNom: string;
  reference: string;
  categorieNom: string | null;
  vignette: string;
  seuilAlerte: number;
}

/** Grandes photos déjà lues ; la vignette fait partie de la clé, une photo remplacée est donc relue. */
const photosLues = new Map<string, string>();

/** Vignette tout de suite, puis la grande photo (plus nette) quand la carte arrive à l'écran. */
function PhotoCarte({ article, charger }: { article: ArticleGrille; charger: (produitId: string, varianteId: string) => Promise<string> }) {
  const cle = `${article.id}|${article.vignette}`;
  const [lue, setLue] = useState<{ cle: string; src: string } | null>(null);
  const cadre = useRef<HTMLSpanElement>(null);
  const chargerRef = useRef(charger);
  chargerRef.current = charger;

  useEffect(() => {
    if (!article.vignette || photosLues.has(cle) || !cadre.current) return;
    let monte = true;
    const observateur = new IntersectionObserver(
      (entrees) => {
        if (!entrees.some((e) => e.isIntersecting)) return;
        observateur.disconnect();
        chargerRef
          .current(article.produitId, article.id)
          .then((src) => {
            if (!src) return;
            photosLues.set(cle, src);
            if (monte) setLue({ cle, src });
          })
          .catch(() => {
            // Grande photo illisible : la vignette reste affichée.
          });
      },
      { rootMargin: "150px" },
    );
    observateur.observe(cadre.current);
    return () => {
      monte = false;
      observateur.disconnect();
    };
  }, [cle, article.id, article.produitId, article.vignette]);

  const src = photosLues.get(cle) || (lue?.cle === cle ? lue.src : "") || article.vignette;
  return (
    <span className="carte-article-photo" ref={cadre}>
      {src ? <img src={src} alt="" /> : <span className="carte-article-lettre">{article.produitNom.trim().charAt(0).toUpperCase() || "?"}</span>}
    </span>
  );
}

/** Quantité au clavier (0,5 kg…) : un champ vidé pendant la frappe ne retire pas l'article. */
function ChampQuantiteCarte({ nom, quantite, onChange }: { nom: string; quantite: number; onChange: (quantite: number) => void }) {
  const [saisie, setSaisie] = useState<string | null>(null);
  return (
    <input
      type="number"
      min={0.01}
      step="any"
      aria-label={`Quantité de ${nom}`}
      value={saisie ?? String(quantite)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setSaisie(e.target.value);
        if (Number(e.target.value) > 0) onChange(Number(e.target.value));
      }}
      onBlur={() => setSaisie(null)}
    />
  );
}

export default function GrilleArticles<T extends ArticleGrille>({
  articles,
  catalogue,
  recherche,
  onEffacerRecherche,
  quantiteDisponible,
  quantiteChoisie,
  prix,
  chargerPhoto,
  onAjouter,
  onQuantite,
}: {
  /** Articles à montrer (recherche et ruptures déjà filtrées). */
  articles: T[];
  /** Tout le catalogue du dépôt, pour la liste des catégories. */
  catalogue: T[];
  recherche: string;
  onEffacerRecherche: () => void;
  /** Stock du dépôt, moins le panier en cours. */
  quantiteDisponible: (article: T) => number;
  quantiteChoisie: (article: T) => number;
  prix: (article: T) => ReactNode;
  chargerPhoto: (produitId: string, varianteId: string) => Promise<string>;
  onAjouter: (article: T) => void;
  /** 0 = retirer de la sélection. */
  onQuantite: (article: T, quantite: number) => void;
}) {
  const [categorie, setCategorie] = useState("");
  const categories = useMemo(
    () =>
      [...new Set(catalogue.map((a) => a.categorieNom || SANS_CATEGORIE))].sort(
        (a, b) => Number(a === SANS_CATEGORIE) - Number(b === SANS_CATEGORIE) || a.localeCompare(b, "fr"),
      ),
    [catalogue],
  );
  // Variantes d'un même article (tailles, couleurs) : même nom, la référence les distingue.
  const produitsAVariantes = useMemo(() => {
    const vus = new Set<string>();
    return new Set(catalogue.filter((a) => vus.has(a.produitId) || !vus.add(a.produitId)).map((a) => a.produitId));
  }, [catalogue]);
  // Une recherche (ou un scan) porte sur toutes les catégories.
  const categorieActive = recherche.trim() || !categories.includes(categorie) ? "" : categorie;
  const visibles = categorieActive ? articles.filter((a) => (a.categorieNom || SANS_CATEGORIE) === categorieActive) : articles;

  function choisirCategorie(nom: string) {
    setCategorie(nom);
    if (recherche) onEffacerRecherche();
  }

  return (
    <>
      {categories.length > 1 && (
        <div className="categories-articles" role="group" aria-label="Catégories">
          {["", ...categories].map((nom) => (
            <button
              key={nom || "tout"}
              type="button"
              className={categorieActive === nom ? "actif" : ""}
              aria-pressed={categorieActive === nom}
              onClick={() => choisirCategorie(nom)}
            >
              {nom || "Tout"}
            </button>
          ))}
        </div>
      )}
      <div className="grille-articles" key={categorieActive}>
        {visibles.map((article) => {
          const choisie = quantiteChoisie(article);
          const reste = quantiteDisponible(article) - choisie;
          const enRupture = reste <= 0 && choisie === 0;
          return (
            <div key={article.id} className={`carte-article${choisie > 0 ? " carte-article--choisie" : ""}${enRupture ? " carte-article--rupture" : ""}`}>
              <button type="button" className="carte-article-zone" title={article.reference || undefined} onClick={() => onAjouter(article)}>
                <PhotoCarte article={article} charger={chargerPhoto} />
                <span className="carte-article-nom">{article.produitNom}</span>
                {produitsAVariantes.has(article.produitId) && article.reference && (
                  <span className="carte-article-stock">{article.reference}</span>
                )}
                <span className="carte-article-prix">{prix(article)}</span>
                <span className="carte-article-stock">
                  {reste <= article.seuilAlerte ? <span className="badge-rupture">{reste <= 0 ? "Plus en stock" : `Reste ${reste}`}</span> : `${reste} en stock`}
                </span>
              </button>
              {choisie > 0 ? (
                <div className="carte-article-quantite">
                  <button type="button" aria-label={`Un de moins : ${article.produitNom}`} onClick={() => onQuantite(article, choisie > 1 ? choisie - 1 : 0)}>
                    <Icone nom="retirer" />
                  </button>
                  <ChampQuantiteCarte nom={article.produitNom} quantite={choisie} onChange={(q) => onQuantite(article, q)} />
                  <button type="button" aria-label={`Un de plus : ${article.produitNom}`} onClick={() => onAjouter(article)}>
                    <Icone nom="ajouter" />
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
        {visibles.length === 0 && <p className="liste-vide">Aucun article ne correspond.</p>}
      </div>
    </>
  );
}
