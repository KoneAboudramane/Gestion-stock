import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";

import { api } from "../api";
import type { LigneTopClient, LigneVentesParJour, Session, SyntheseVentes } from "../api";
import { useDevise } from "../contexts/DeviseContext";
import { useSynchro } from "../contexts/SynchroContext";
import { produitsDormants, syntheseVentes, topClients, ventesParJour, type LigneProduitDormant } from "../services/rapports";
import { listerDepotsDetail, listerDestockages, listerStock, type DestockageResume, type LigneStock } from "../services/stock";
import { journeeCaisse } from "../services/tresorerie";
import { listerCredits, type CreditResume } from "../services/clients";
import { formaterMontant } from "../lib/formatage";
import Icone from "../components/Icone";

/**
 * Port de client-electron/src/pages/TableauDeBord.tsx : mêmes cartes, graphique
 * et listes (dont « Crédits en attente »). Tout est calculé sur l'appareil
 * (services/rapports.ts, services/stock.ts), comme au bureau : le tableau de bord
 * marche sans internet et montre aussi les ventes reçues du poste principal.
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

const FORMATEUR_DATE_LONGUE = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

function formatJour(date: Date): string {
  const annee = date.getFullYear();
  const mois = String(date.getMonth() + 1).padStart(2, "0");
  const jour = String(date.getDate()).padStart(2, "0");
  return `${annee}-${mois}-${jour}`;
}

function plageDerniersJours(nombreJours: number): { debut: string; fin: string } {
  const aujourdHui = new Date();
  const debut = new Date(aujourdHui);
  debut.setDate(aujourdHui.getDate() - (nombreJours - 1));
  return { debut: `${formatJour(debut)}T00:00:00.000Z`, fin: `${formatJour(aujourdHui)}T23:59:59.999Z` };
}

function parseJourLocal(chaineJour: string): Date {
  const [annee, mois, jour] = chaineJour.split("-").map(Number);
  return new Date(annee, mois - 1, jour);
}

function construireSerieJours(debut: string, fin: string, donnees: LigneVentesParJour[]): LigneVentesParJour[] {
  const parJour = new Map(donnees.map((d) => [d.jour, d.totalNet]));
  const serie: LigneVentesParJour[] = [];
  const curseur = parseJourLocal(debut.slice(0, 10));
  const finDate = parseJourLocal(fin.slice(0, 10));
  while (curseur <= finDate) {
    const jour = formatJour(curseur);
    serie.push({ jour, totalNet: parJour.get(jour) ?? 0 });
    curseur.setDate(curseur.getDate() + 1);
  }
  return serie;
}

/**
 * Fait défiler un nombre de 0 jusqu'à `valeurCible` (effet "compteur qui
 * tourne" sur les cartes de statistiques). Repart de 0 à chaque nouvelle
 * cible reçue (donc une seule fois par ouverture de page dans la pratique,
 * puisque la synthèse du jour n'est chargée qu'au montage). Respecte
 * prefers-reduced-motion en affichant directement la valeur finale.
 */
function useCompteurAnime(valeurCible: number | null, dureeMs = 900): number {
  const [valeurAffichee, setValeurAffichee] = useState(0);
  const reduireMouvement = useRef(
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    if (valeurCible === null) return;
    const cible = valeurCible;
    if (reduireMouvement.current) {
      setValeurAffichee(cible);
      return;
    }
    const depart = performance.now();
    let idAnimation: number;
    function etape(maintenant: number) {
      const progression = Math.min(1, (maintenant - depart) / dureeMs);
      const facilite = 1 - Math.pow(1 - progression, 3); // ease-out cubic
      setValeurAffichee(Math.round(cible * facilite));
      if (progression < 1) idAnimation = requestAnimationFrame(etape);
    }
    idAnimation = requestAnimationFrame(etape);
    return () => cancelAnimationFrame(idAnimation);
  }, [valeurCible, dureeMs]);

  return valeurCible === null ? 0 : valeurAffichee;
}

type SensVariation = "hausse" | "baisse" | "stable" | "nouveau";

/**
 * Variation du CA du jour vs hier, affichée en petit badge à côté de la
 * valeur. "précédent" à 0 est un cas particulier : un pourcentage n'a pas de
 * sens (division par zéro) — on affiche "Nouveau" plutôt qu'un % absurde. Si
 * les deux valent 0, rien à signaler (pas de badge).
 */
function calculerVariation(actuel: number | null, precedent: number | null): { texte: string; sens: SensVariation } | null {
  if (actuel === null || precedent === null) return null;
  if (precedent === 0) {
    if (actuel === 0) return null;
    return { texte: "Nouveau", sens: "nouveau" };
  }
  const pourcentage = Math.round(((actuel - precedent) / precedent) * 100);
  if (pourcentage === 0) return { texte: "0%", sens: "stable" };
  return { texte: `${pourcentage > 0 ? "+" : ""}${pourcentage}%`, sens: pourcentage > 0 ? "hausse" : "baisse" };
}

const OPTIONS_PERIODE_GRAPHIQUE = [
  { valeur: "14", label: "14 derniers jours" },
  { valeur: "30", label: "30 derniers jours" },
  { valeur: "90", label: "90 derniers jours" },
  { valeur: "personnalise", label: "Période personnalisée" },
] as const;

type PeriodeGraphique = (typeof OPTIONS_PERIODE_GRAPHIQUE)[number]["valeur"];

/**
 * Courbe lissée passant exactement par chaque point, via une spline cubique
 * monotone (méthode de Fritsch-Carlson, la même que la courbe "monotoneX" de
 * D3) : contrairement à un lissage de Catmull-Rom classique, les tangentes
 * sont ajustées pour que la courbe ne déborde jamais sous/au-dessus des
 * valeurs voisines — essentiel ici pour ne pas laisser la courbe plonger sous
 * l'axe 0 autour d'une suite de jours sans vente.
 */
function ligneLissee(points: { x: number; y: number }[]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M ${points[0].x} ${points[0].y}`;
  if (n === 2) return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const dxs: number[] = [];
  const pentes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dxs.push(xs[i + 1] - xs[i]);
    pentes.push((ys[i + 1] - ys[i]) / dxs[i]);
  }

  const tangentes: number[] = [pentes[0]];
  for (let i = 1; i < n - 1; i++) {
    tangentes.push(pentes[i - 1] * pentes[i] <= 0 ? 0 : (pentes[i - 1] + pentes[i]) / 2);
  }
  tangentes.push(pentes[n - 2]);

  for (let i = 0; i < n - 1; i++) {
    if (pentes[i] === 0) {
      tangentes[i] = 0;
      tangentes[i + 1] = 0;
      continue;
    }
    const a = tangentes[i] / pentes[i];
    const b = tangentes[i + 1] / pentes[i];
    const h = Math.sqrt(a * a + b * b);
    if (h > 3) {
      const t = 3 / h;
      tangentes[i] = t * a * pentes[i];
      tangentes[i + 1] = t * b * pentes[i];
    }
  }

  let d = `M ${xs[0]} ${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const dx = dxs[i];
    const cp1x = xs[i] + dx / 3;
    const cp1y = ys[i] + (tangentes[i] * dx) / 3;
    const cp2x = xs[i + 1] - dx / 3;
    const cp2y = ys[i + 1] - (tangentes[i + 1] * dx) / 3;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${xs[i + 1]} ${ys[i + 1]}`;
  }
  return d;
}

/** Pas « rond » pour l'axe des montants (1, 2, 2,5 ou 5 × 10ⁿ). */
function pasArrondi(maximum: number, nombreNiveaux: number): number {
  const brut = maximum / nombreNiveaux;
  const puissance = Math.pow(10, Math.floor(Math.log10(brut)));
  const relatif = brut / puissance;
  const facteur = relatif <= 1 ? 1 : relatif <= 2 ? 2 : relatif <= 2.5 ? 2.5 : relatif <= 5 ? 5 : 10;
  return facteur * puissance;
}

/** Montant court pour l'axe : 850, 12 k, 1,5 M. */
function montantCourt(valeur: number): string {
  if (valeur >= 1_000_000) return `${(valeur / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;
  if (valeur >= 1_000) return `${(valeur / 1_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k`;
  return String(Math.round(valeur));
}

/**
 * Courbe du chiffre d'affaires par jour (refaite le 2026-12-13) : dessinée à la
 * vraie largeur de son cadre (avant, le dessin était étiré — textes déformés),
 * axe des montants en valeurs rondes et courtes, dates avec le mois, points
 * seulement les jours de vente, infobulle lisible dans tous les thèmes, et un
 * résumé de la période au-dessus (total, meilleur jour, moyenne par jour).
 */
function GraphiqueVentesJournalieres({ serie, devise }: { serie: LigneVentesParJour[]; devise: string }) {
  const conteneurRef = useRef<HTMLDivElement>(null);
  const [largeur, setLargeur] = useState(700);
  const [indexSurvole, setIndexSurvole] = useState<number | null>(null);
  // Courbe ou diagramme en barres (2026-12-13), choix gardé sur l'appareil.
  const [mode, setMode] = useState<"courbe" | "barres">(() =>
    localStorage.getItem("gs_graphique_ca") === "barres" ? "barres" : "courbe",
  );
  function changerMode(nouveau: "courbe" | "barres") {
    setMode(nouveau);
    localStorage.setItem("gs_graphique_ca", nouveau);
  }
  const enBarres = mode === "barres";

  useEffect(() => {
    const element = conteneurRef.current;
    if (!element) return;
    const mesurer = () => setLargeur(Math.max(280, Math.round(element.clientWidth)));
    mesurer();
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(element);
    return () => observateur.disconnect();
  }, []);

  const hauteur = 230;
  const margeBasse = 28;
  const margeHaute = 14;
  const margeGauche = 52;
  const margeDroite = 18;
  const largeurUtile = largeur - margeGauche - margeDroite;
  const hauteurDisponible = hauteur - margeBasse - margeHaute;
  const nombreNiveaux = 4;
  const pasY = pasArrondi(Math.max(1, ...serie.map((j) => j.totalNet)), nombreNiveaux);
  const maximum = pasY * nombreNiveaux;
  // En barres, chaque jour a sa case (barre centrée dedans) ; en courbe, les
  // points vont d'un bord à l'autre.
  const pas = enBarres ? largeurUtile / Math.max(1, serie.length) : serie.length > 1 ? largeurUtile / (serie.length - 1) : 0;
  const largeurBarre = Math.max(2, Math.min(36, pas * 0.7));
  const bas = hauteur - margeBasse;

  const points = serie.map((j, i) => ({
    x: enBarres ? margeGauche + (i + 0.5) * pas : serie.length > 1 ? margeGauche + i * pas : margeGauche + largeurUtile / 2,
    y: margeHaute + hauteurDisponible - (j.totalNet / maximum) * hauteurDisponible,
    jour: j.jour,
    totalNet: j.totalNet,
  }));

  const chemin = ligneLissee(points);
  const cheminAire =
    points.length > 0 ? `${chemin} L ${points[points.length - 1].x} ${bas} L ${points[0].x} ${bas} Z` : "";

  // Une date tous les ~64 px au plus ; le mois s'écrit au 1er libellé et à
  // chaque changement de mois.
  const pasEtiquette = Math.max(1, Math.ceil(serie.length / Math.max(2, Math.floor(largeurUtile / 64))));
  let moisPrecedent = "";
  const etiquettes = points
    .map((p, i) => ({ p, i }))
    .filter(({ i }) => i % pasEtiquette === 0)
    .map(({ p, i }) => {
      const date = new Date(`${p.jour}T00:00:00`);
      const mois = date.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "");
      const texte = mois !== moisPrecedent ? `${date.getDate()} ${mois}` : String(date.getDate());
      moisPrecedent = mois;
      return { x: p.x, texte, i };
    });

  const total = serie.reduce((t, j) => t + j.totalNet, 0);
  const meilleur = serie.reduce<LigneVentesParJour | null>((m, j) => (!m || j.totalNet > m.totalNet ? j : m), null);
  const joursAvecVente = serie.filter((j) => j.totalNet > 0).length;
  const dateCourte = (jour: string) =>
    new Date(`${jour}T00:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

  function gererSurvol(evenement: React.MouseEvent<SVGSVGElement>) {
    if (points.length === 0) return;
    const rect = evenement.currentTarget.getBoundingClientRect();
    const x = evenement.clientX - rect.left;
    const indexApprox = pas > 0 ? (enBarres ? Math.floor((x - margeGauche) / pas) : Math.round((x - margeGauche) / pas)) : 0;
    setIndexSurvole(Math.min(points.length - 1, Math.max(0, indexApprox)));
  }

  const pointActif = indexSurvole !== null ? points[indexSurvole] : null;
  const afficherPointsVente = joursAvecVente <= 45;

  return (
    <div className="conteneur-graphique-ventes" ref={conteneurRef}>
      <div className="resume-graphique-ventes">
        <div>
          <span>Total de la période</span>
          <strong>
            {formaterMontant(total)} {devise}
          </strong>
        </div>
        <div>
          <span>Meilleur jour</span>
          <strong>
            {meilleur ? `${formaterMontant(meilleur.totalNet)} ${devise}` : "—"}
            {meilleur && <em> · {dateCourte(meilleur.jour)}</em>}
          </strong>
        </div>
        <div>
          <span>Moyenne par jour</span>
          <strong>
            {formaterMontant(Math.round(total / Math.max(1, serie.length)))} {devise}
          </strong>
        </div>
        <div>
          <span>Jours avec vente</span>
          <strong>
            {joursAvecVente} / {serie.length}
          </strong>
        </div>
      </div>
      <div className="bascule-vue bascule-graphique-ventes" role="group" aria-label="Type de graphique">
        <button type="button" className={!enBarres ? "actif" : ""} onClick={() => changerMode("courbe")}>
          <Icone nom="rapports" /> Courbe
        </button>
        <button type="button" className={enBarres ? "actif" : ""} onClick={() => changerMode("barres")}>
          <Icone nom="diagramme" /> Diagramme
        </button>
      </div>
      <div className="zone-graphique-ventes">
        <svg
          width={largeur}
          height={hauteur}
          viewBox={`0 0 ${largeur} ${hauteur}`}
          className="graphique-ventes"
          role="img"
          aria-label="Chiffre d'affaires par jour"
          onMouseMove={gererSurvol}
          onMouseLeave={() => setIndexSurvole(null)}
        >
          {Array.from({ length: nombreNiveaux + 1 }, (_, n) => {
            const y = margeHaute + hauteurDisponible - (n / nombreNiveaux) * hauteurDisponible;
            return (
              <g key={n}>
                <line x1={margeGauche} y1={y} x2={largeur - margeDroite} y2={y} className="grille-graphique-ventes" />
                <text x={margeGauche - 8} y={y + 4} textAnchor="end" className="etiquette-axe-graphique">
                  {montantCourt(pasY * n)}
                </text>
              </g>
            );
          })}

          {enBarres &&
            points.map((p, i) =>
              p.totalNet > 0 ? (
                <rect
                  key={p.jour}
                  x={p.x - largeurBarre / 2}
                  y={p.y}
                  width={largeurBarre}
                  height={Math.max(1, bas - p.y)}
                  className={`barre-vente-jour${i === indexSurvole ? " barre-vente-jour--active" : ""}`}
                />
              ) : null,
            )}

          {!enBarres && cheminAire && <path d={cheminAire} className="aire-vente-jour" />}
          {!enBarres && <path d={chemin} className="ligne-vente-jour" fill="none" pathLength={1} />}

          {pointActif && !enBarres && (
            <line x1={pointActif.x} y1={margeHaute} x2={pointActif.x} y2={bas} className="ligne-survol-graphique" />
          )}

          {!enBarres && points.map((p, i) =>
            i === indexSurvole || (afficherPointsVente && p.totalNet > 0) ? (
              <circle
                key={p.jour}
                cx={p.x}
                cy={p.y}
                r={i === indexSurvole ? 5 : 3}
                className={`point-vente-jour${i === indexSurvole ? " point-vente-jour--actif" : ""}`}
              />
            ) : null,
          )}

          {etiquettes.map((e) => (
            <text
              key={e.i}
              x={e.x}
              y={hauteur - 8}
              textAnchor={enBarres ? "middle" : e.i === 0 ? "start" : e.i === points.length - 1 ? "end" : "middle"}
              className="etiquette-jour-graphique"
            >
              {e.texte}
            </text>
          ))}
        </svg>
        {pointActif && (
          <div
            className="infobulle-graphique-ventes"
            style={{ left: `${Math.min(largeur - 80, Math.max(80, pointActif.x))}px`, top: `${Math.max(0, pointActif.y - 58)}px` }}
          >
            <strong>
              {formaterMontant(pointActif.totalNet)} {devise}
            </strong>
            <span>
              {new Date(`${pointActif.jour}T00:00:00`).toLocaleDateString("fr-FR", {
                weekday: "short",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TableauDeBord({
  session,
  onNaviguer,
}: {
  session: Session;
  onNaviguer: (zone: string) => void;
}) {
  const peutVoirBenefices = !!session.permissions.voir_benefices_achat;
  const devise = useDevise();
  // Les chiffres se relisent à la fin de chaque synchronisation : sur un
  // appareil neuf (ou juste après la connexion), la base locale se remplit
  // pendant que le tableau de bord est déjà affiché — sans ça il restait figé
  // à « 0 FCFA » alors que les ventes arrivaient.
  const { etat: etatSynchro, enCours: synchroEnCours } = useSynchro();
  const derniereSynchro = etatSynchro?.derniereSynchro ?? null;
  const premiereSynchroEnCours = synchroEnCours && !derniereSynchro;
  // Tuiles de déstockage : elles montrent des coûts d'achat.
  const peutVoirStockValeur =
    !!session.permissions.gerer_produits_stock_achats || !!session.permissions.voir_rapports_complets;
  // 4e carte « Aujourd'hui » (2026-12-13) : espèces encaissées dans la
  // journée, même calcul que la Trésorerie (ventes en espèces + crédits
  // remboursés en espèces). Dépôt du compte s'il en a un, sinon tous les dépôts.
  const peutVoirTresorerie = !!session.permissions.consulter_tresorerie;
  const [especesJour, setEspecesJour] = useState<number | null>(null);
  const [especesTousDepots, setEspecesTousDepots] = useState(false);
  useEffect(() => {
    if (!peutVoirTresorerie) return;
    let annule = false;
    (async () => {
      const debut = new Date();
      debut.setHours(0, 0, 0, 0);
      const fin = new Date(debut);
      fin.setDate(fin.getDate() + 1);
      const depotIds = session.depotId ? [session.depotId] : (await listerDepotsDetail(session.boutiqueId)).map((d) => d.id);
      let total = 0;
      for (const depotId of depotIds) {
        const journee = await journeeCaisse(session.boutiqueId, depotId, debut.toISOString(), fin.toISOString());
        total += journee.entrees
          .filter((l) => l.categorie === "vente_especes" || l.categorie === "remboursement_credit")
          .reduce((t, l) => t + l.montant, 0);
      }
      if (!annule) {
        setEspecesJour(total);
        setEspecesTousDepots(depotIds.length > 1);
      }
    })().catch(() => {});
    return () => {
      annule = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId, session.depotId, peutVoirTresorerie, derniereSynchro]);
  const [dormants, setDormants] = useState<LigneProduitDormant[]>([]);
  const [destockagesEnCours, setDestockagesEnCours] = useState<DestockageResume[]>([]);
  const [synthese, setSynthese] = useState<SyntheseVentes | null>(null);
  const [totalNetVeille, setTotalNetVeille] = useState<number | null>(null);
  const [ruptures, setRuptures] = useState<LigneStock[]>([]);
  const [creditsEnCours, setCreditsEnCours] = useState<CreditResume[]>([]);
  const [serieVentes, setSerieVentes] = useState<LigneVentesParJour[]>([]);
  const [meilleursClients, setMeilleursClients] = useState<LigneTopClient[]>([]);
  const [periodeGraphique, setPeriodeGraphique] = useState<PeriodeGraphique>("14");
  const [debutPerso, setDebutPerso] = useState(() => plageDerniersJours(14).debut.slice(0, 10));
  const [finPerso, setFinPerso] = useState(() => plageDerniersJours(14).fin.slice(0, 10));
  const [periodeClients, setPeriodeClients] = useState<PeriodeGraphique>("90");
  const [debutClientsPerso, setDebutClientsPerso] = useState(() => plageDerniersJours(90).debut.slice(0, 10));
  const [finClientsPerso, setFinClientsPerso] = useState(() => plageDerniersJours(90).fin.slice(0, 10));

  useEffect(() => {
    if (peutVoirStockValeur) {
      produitsDormants(session.boutiqueId, 60).then((d) => setDormants(d.filter((l) => !l.enDestockage)));
      listerDestockages(session.boutiqueId).then((d) => setDestockagesEnCours(d.filter((l) => l.statut === "en_cours")));
    }
    api.rapports.plageDates("jour").then((plage) => {
      syntheseVentes(session.boutiqueId, plage.debut, plage.fin).then(setSynthese);
    });
    listerStock(session.boutiqueId).then((lignes) => setRuptures(lignes.filter((l) => l.enRupture)));
    listerCredits(session.boutiqueId, undefined, "en_cours").then(setCreditsEnCours);

    const hier = new Date();
    hier.setDate(hier.getDate() - 1);
    const jourHier = formatJour(hier);
    syntheseVentes(session.boutiqueId, `${jourHier}T00:00:00.000Z`, `${jourHier}T23:59:59.999Z`).then((s) =>
      setTotalNetVeille(s.totalNet),
    );
  }, [derniereSynchro]);

  useEffect(() => {
    const plage =
      periodeGraphique === "personnalise"
        ? { debut: `${debutPerso}T00:00:00.000Z`, fin: `${finPerso}T23:59:59.999Z` }
        : plageDerniersJours(Number(periodeGraphique));
    ventesParJour(session.boutiqueId, plage.debut, plage.fin).then((donnees) =>
      setSerieVentes(construireSerieJours(plage.debut, plage.fin, donnees)),
    );
  }, [periodeGraphique, debutPerso, finPerso, derniereSynchro]);

  useEffect(() => {
    const plage =
      periodeClients === "personnalise"
        ? { debut: `${debutClientsPerso}T00:00:00.000Z`, fin: `${finClientsPerso}T23:59:59.999Z` }
        : plageDerniersJours(Number(periodeClients));
    topClients(session.boutiqueId, plage.debut, plage.fin, 5).then(setMeilleursClients);
  }, [periodeClients, debutClientsPerso, finClientsPerso, derniereSynchro]);

  const nombreVentesAnime = useCompteurAnime(synthese?.nombreVentes ?? null);
  const totalNetAnime = useCompteurAnime(synthese?.totalNet ?? null);
  const beneficeAnime = useCompteurAnime(synthese?.beneficeTotal ?? null);
  const ruptureAnimee = useCompteurAnime(ruptures.length);
  const soldeTotalDu = creditsEnCours.reduce((somme, c) => somme + Number(c.solde), 0);
  const soldeAnime = useCompteurAnime(soldeTotalDu);
  const variationCA = calculerVariation(synthese?.totalNet ?? null, totalNetVeille);

  return (
    <div className="page-produits page-tableau-bord page-accueil">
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
      <div className="entete-tableau-bord">
        <h2>Bonjour, {session.username}</h2>
        <span className="date-tableau-bord">{FORMATEUR_DATE_LONGUE.format(new Date())}</span>
      </div>
      {premiereSynchroEnCours && (
        <div className="message-avertissement bandeau-premiere-synchro" role="status">
          ⟳ Synchronisation en cours : les chiffres de la boutique arrivent, ils vont se mettre à jour tout seuls.
        </div>
      )}

      {/* Deux groupes de cartes, chacun sur une ligne pleine (2026-12-13) :
          avant, 7 cartes dans une grille de 5 laissaient 2 cartes seules en bas. */}
      <h3 className="titre-groupe-stats">Aujourd'hui</h3>
      <div className="grille-tableau-bord grille-tableau-bord--jour">
        <div className="carte-stat carte-stat--bleu">
          <span className="carte-stat-icone" aria-hidden="true"><Icone nom="facture" /></span>
          <span className="carte-stat-corps">
            <span className="carte-stat-label">
              Ventes du jour
              <span className="point-vivant" title="Chiffre du jour, mis à jour en direct" />
            </span>
            <span className="carte-stat-valeur">{synthese ? nombreVentesAnime : ""}</span>
          </span>
        </div>
        <div className="carte-stat carte-stat--vert">
          <span className="carte-stat-icone" aria-hidden="true"><Icone nom="tresorerie" /></span>
          <span className="carte-stat-corps">
            <span className="carte-stat-label">CA du jour</span>
            <span className="carte-stat-valeur-ligne">
              <span className="carte-stat-valeur">{synthese ? `${formaterMontant(totalNetAnime)} ${devise}` : ""}</span>
              {variationCA && (
                <span className={`badge-variation badge-variation--${variationCA.sens}`}>
                  {variationCA.sens === "hausse" && "▲ "}
                  {variationCA.sens === "baisse" && "▼ "}
                  {variationCA.texte}
                </span>
              )}
            </span>
          </span>
        </div>
        {peutVoirBenefices && (
          <div className="carte-stat carte-stat--violet">
            <span className="carte-stat-icone" aria-hidden="true"><Icone nom="rapports" /></span>
            <span className="carte-stat-corps">
              <span className="carte-stat-label">Bénéfice du jour</span>
              <span className="carte-stat-valeur">{synthese ? `${formaterMontant(beneficeAnime)} ${devise}` : ""}</span>
            </span>
          </div>
        )}
        {peutVoirTresorerie && (
          <button
            type="button"
            className="carte-stat carte-stat--sarcelle carte-stat--cliquable"
            onClick={() => onNaviguer("tresorerie")}
            title="Ventes et crédits payés en espèces aujourd'hui — voir la trésorerie"
          >
            <span className="carte-stat-icone" aria-hidden="true"><Icone nom="argent" /></span>
            <span className="carte-stat-corps">
              <span className="carte-stat-label">Espèces encaissées</span>
              <span className="carte-stat-valeur">{especesJour === null ? "" : `${formaterMontant(especesJour)} ${devise}`}</span>
              <span className="carte-stat-detail">
                {especesTousDepots ? "Tous les dépôts" : "Ventes + crédits"}
              </span>
            </span>
          </button>
        )}
      </div>
      <h3 className="titre-groupe-stats">À surveiller</h3>
      <div className="grille-tableau-bord grille-tableau-bord--surveiller">
        <div className={`carte-stat carte-stat--ambre ${ruptures.length > 0 ? "carte-stat--alerte" : ""}`}>
          <span className="carte-stat-icone" aria-hidden="true"><Icone nom="stock" /></span>
          <span className="carte-stat-corps">
            <span className="carte-stat-label">Alertes de rupture</span>
            <span className={`carte-stat-valeur ${ruptures.length > 0 ? "carte-stat-alerte" : ""}`}>
              {ruptureAnimee}
            </span>
          </span>
        </div>
        <div className={`carte-stat carte-stat--indigo ${soldeTotalDu > 0 ? "carte-stat--alerte" : ""}`}>
          <span className="carte-stat-icone" aria-hidden="true"><Icone nom="clients" /></span>
          <span className="carte-stat-corps">
            <span className="carte-stat-label">Crédits en attente</span>
            <span className={`carte-stat-valeur ${soldeTotalDu > 0 ? "carte-stat-alerte" : ""}`}>
              {formaterMontant(soldeAnime)} {devise}
            </span>
          </span>
        </div>
        {peutVoirStockValeur && (
          <button
            type="button"
            className={`carte-stat carte-stat--ambre carte-stat--cliquable ${dormants.length > 0 ? "carte-stat--alerte" : ""}`}
            onClick={() => onNaviguer("rapports:dormants")}
            title="Voir les produits dormants"
          >
            <span className="carte-stat-icone" aria-hidden="true"><Icone nom="dormant" /></span>
            <span className="carte-stat-corps">
              <span className="carte-stat-label">Argent qui dort</span>
              <span className="carte-stat-valeur">
                {formaterMontant(dormants.reduce((somme, d) => somme + d.valeurImmobilisee, 0))} {devise}
              </span>
              <span className="carte-stat-detail">
                {dormants.length} article{dormants.length > 1 ? "s" : ""} sans vente depuis 60 jours
              </span>
            </span>
          </button>
        )}
        {peutVoirStockValeur && (
          <button
            type="button"
            className="carte-stat carte-stat--violet carte-stat--cliquable"
            onClick={() => onNaviguer("rapports:destockages")}
            title="Voir le bilan des déstockages"
          >
            <span className="carte-stat-icone" aria-hidden="true"><Icone nom="articles" /></span>
            <span className="carte-stat-corps">
              <span className="carte-stat-label">Déstockages en cours</span>
              <span className="carte-stat-valeur">{destockagesEnCours.length}</span>
              <span className="carte-stat-detail">
                {formaterMontant(destockagesEnCours.reduce((somme, d) => somme + d.chiffreAffaires, 0))} {devise} déjà
                récupérés
              </span>
            </span>
          </button>
        )}
      </div>

      <div className="detail-produit">
        <h3>Actions rapides</h3>
        <div className="grille-documents-comptables">
          <button type="button" className="carte-document-comptable" onClick={() => onNaviguer("caisse")}>
            <span className="icone-document-comptable"><Icone nom="facture" /></span>
            Nouvelle vente
          </button>
          <button type="button" className="carte-document-comptable" onClick={() => onNaviguer("produits")}>
            <span className="icone-document-comptable"><Icone nom="articles" /></span>
            Gérer les articles
          </button>
          <button type="button" className="carte-document-comptable" onClick={() => onNaviguer("stock")}>
            <span className="icone-document-comptable"><Icone nom="stock" /></span>
            Voir le stock
          </button>
          <button type="button" className="carte-document-comptable" onClick={() => onNaviguer("achats:nouveau")}>
            <span className="icone-document-comptable"><Icone nom="achats" /></span>
            Nouvel achat
          </button>
          <button type="button" className="carte-document-comptable" onClick={() => onNaviguer("clients")}>
            <span className="icone-document-comptable"><Icone nom="clients" /></span>
            Clients & crédit
          </button>
        </div>
      </div>

      <div className="detail-produit detail-produit--hero">
        <div className="entete-detail">
          <h3>
            <button type="button" className="lien-titre-carte" onClick={() => onNaviguer("rapports:tout")}>
              <Icone nom="rapports" /> Chiffre d'affaires <span aria-hidden="true">→</span>
            </button>
          </h3>
          <div className="barre-actions">
            <select
              value={periodeGraphique}
              onChange={(e) => setPeriodeGraphique(e.target.value as PeriodeGraphique)}
            >
              {OPTIONS_PERIODE_GRAPHIQUE.map((o) => (
                <option key={o.valeur} value={o.valeur}>
                  {o.label}
                </option>
              ))}
            </select>
            {periodeGraphique === "personnalise" && (
              <>
                <input type="date" value={debutPerso} onChange={(e) => setDebutPerso(e.target.value)} />
                <input type="date" value={finPerso} onChange={(e) => setFinPerso(e.target.value)} />
              </>
            )}
          </div>
        </div>
        {serieVentes.length === 0 ? (
          <p className="note-aide">Chargement…</p>
        ) : serieVentes.every((j) => j.totalNet === 0) ? (
          <p className="note-aide">Aucune vente sur cette période.</p>
        ) : (
          <GraphiqueVentesJournalieres serie={serieVentes} devise={devise} />
        )}
      </div>

      <div className="deux-colonnes">
        <div className="detail-produit">
          <h3>
            <button type="button" className="lien-titre-carte" onClick={() => onNaviguer("stock:rupture")}>
              <Icone nom="stock" /> Alertes de rupture <span aria-hidden="true">→</span>
            </button>
          </h3>
          <div className="zone-tableau-scroll">
            <table className="tableau-catalogue carte-mobile tableau-bord-liste">
              <thead>
                <tr>
                  <th className="col-numero">N°</th>
                  <th>Désignation</th>
                  <th className="col-depot">Dépôt</th>
                  <th className="col-nombre">Quantité</th>
                  <th className="col-nombre">Seuil</th>
                </tr>
              </thead>
              <tbody>
                {ruptures.slice(0, 5).map((l, index) => (
                  <tr key={l.id} onClick={() => onNaviguer("stock:rupture")}>
                    <td data-label="N°" className="col-numero">{index + 1}</td>
                    <td data-label="Désignation" title={l.produitNom}>{l.produitNom}</td>
                    <td data-label="Dépôt" className="col-discrete" title={l.depotNom}>{l.depotNom}</td>
                    <td data-label="Quantité" className="col-nombre">
                      <span className={`pastille-quantite${Number(l.quantite) <= 0 ? " pastille-quantite--zero" : ""}`}>
                        {l.quantite}
                      </span>
                    </td>
                    <td data-label="Seuil" className="col-nombre col-discrete">{l.seuilAlerte}</td>
                  </tr>
                ))}
                {ruptures.length === 0 && (
                  <tr>
                    <td colSpan={5} className="liste-vide">
                      Aucune rupture de stock.
                    </td>
                  </tr>
                )}
                {Array.from({ length: Math.max(0, 5 - Math.max(1, Math.min(ruptures.length, 5))) }).map((_, i) => (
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
          <button type="button" className="bouton-voir-plus" onClick={() => onNaviguer("stock:rupture")}>
            Voir plus{ruptures.length > 5 ? ` (${ruptures.length - 5} autres)` : ""} →
          </button>
        </div>

        <div className="detail-produit">
          <div className="entete-detail">
            <h3>
              <button type="button" className="lien-titre-carte" onClick={() => onNaviguer("rapports:topClients")}>
                <Icone nom="trophee" /> Meilleurs clients <span aria-hidden="true">→</span>
              </button>
            </h3>
            <div className="barre-actions">
              <select value={periodeClients} onChange={(e) => setPeriodeClients(e.target.value as PeriodeGraphique)}>
                {OPTIONS_PERIODE_GRAPHIQUE.map((o) => (
                  <option key={o.valeur} value={o.valeur}>
                    {o.label}
                  </option>
                ))}
              </select>
              {periodeClients === "personnalise" && (
                <>
                  <input
                    type="date"
                    value={debutClientsPerso}
                    onChange={(e) => setDebutClientsPerso(e.target.value)}
                  />
                  <input type="date" value={finClientsPerso} onChange={(e) => setFinClientsPerso(e.target.value)} />
                </>
              )}
            </div>
          </div>
          <div className="zone-tableau-scroll">
            <table className="tableau-catalogue carte-mobile tableau-bord-liste">
              <thead>
                <tr>
                  <th className="col-numero">N°</th>
                  <th>Client</th>
                  <th className="col-nombre">Ventes</th>
                  <th className="col-nombre col-large">CA généré</th>
                </tr>
              </thead>
              <tbody>
                {meilleursClients.map((c, index) => (
                  <tr key={c.clientId} onClick={() => onNaviguer("clients")}>
                    <td data-label="N°" className="col-numero">{index + 1}</td>
                    <td data-label="Client">{c.clientNom}</td>
                    <td data-label="Ventes" className="col-nombre">{c.nombreVentes}</td>
                    <td data-label="CA généré" className="col-nombre col-montant">
                      {formaterMontant(c.totalNet)} {devise}
                    </td>
                  </tr>
                ))}
                {meilleursClients.length === 0 && (
                  <tr>
                    <td colSpan={4} className="liste-vide">
                      Aucune vente à un client identifié sur la période.
                    </td>
                  </tr>
                )}
                {Array.from({ length: Math.max(0, 5 - Math.max(1, meilleursClients.length)) }).map((_, i) => (
                  <tr key={`vide-${i}`} className="ligne-groupe-vide">
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                    <td>&nbsp;</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="bouton-voir-plus" onClick={() => onNaviguer("rapports:topClients")}>
            Voir plus →
          </button>
        </div>
      </div>

      <div className="detail-produit">
        <h3>
          <button type="button" className="lien-titre-carte" onClick={() => onNaviguer("clients:credits")}>
            <Icone nom="clients" /> Crédits en attente <span aria-hidden="true">→</span>
          </button>
        </h3>
        <div className="zone-tableau-scroll">
          <table className="tableau-catalogue carte-mobile tableau-bord-liste">
            <thead>
              <tr>
                <th className="col-numero">N°</th>
                <th>Client</th>
                <th>Vente</th>
                <th className="col-nombre col-large">Solde</th>
              </tr>
            </thead>
            <tbody>
              {creditsEnCours.slice(0, 5).map((c, index) => (
                <tr key={c.id} onClick={() => onNaviguer("clients:credits")}>
                  <td data-label="N°" className="col-numero">{index + 1}</td>
                  <td data-label="Client">{c.clientNom}</td>
                  <td data-label="Vente" className="col-discrete">{c.venteNumero ?? ""}</td>
                  <td data-label="Solde" className="col-nombre col-montant col-montant--du">
                    {formaterMontant(c.solde)} {devise}
                  </td>
                </tr>
              ))}
              {creditsEnCours.length === 0 && (
                <tr>
                  <td colSpan={4} className="liste-vide">
                    Aucun crédit en attente.
                  </td>
                </tr>
              )}
              {Array.from({ length: Math.max(0, 5 - Math.max(1, Math.min(creditsEnCours.length, 5))) }).map((_, i) => (
                <tr key={`vide-${i}`} className="ligne-groupe-vide">
                  <td>&nbsp;</td>
                  <td>&nbsp;</td>
                  <td>&nbsp;</td>
                  <td>&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="bouton-voir-plus" onClick={() => onNaviguer("clients:credits")}>
          Voir plus{creditsEnCours.length > 5 ? ` (${creditsEnCours.length - 5} autres)` : ""} →
        </button>
      </div>
    </div>
  );
}
