// Icônes de l'application : dessins Lucide (https://lucide.dev, licence ISC,
// voir LICENCE-LUCIDE.txt), recopiés dans partage/composants/Icone.tsx pour
// marcher sans internet et sans dépendance à installer.
//
// Ajouter une icône : une ligne dans NOMS ci-dessous, puis
//   npm pack lucide-static   (dans un dossier temporaire, à décompresser)
//   node partage/icones/generer.mjs <dossier>/package/icons
//   node partage/verifier-copies.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Nom dans l'application → nom du dessin Lucide. */
const NOMS = {
  accueil: "house",
  tableauDeBord: "layout-dashboard",
  caisse: "shopping-cart",
  articles: "tag",
  stock: "package",
  historique: "history",
  achats: "truck",
  clients: "users",
  comptes: "wallet",
  tresorerie: "banknote",
  depenses: "receipt",
  rapports: "chart-line",
  comptabilite: "book-open",
  notifications: "bell",
  messages: "message-circle",
  boutique: "store",
  verrou: "lock",
  deconnexion: "log-out",
  attention: "triangle-alert",
  bloque: "ban",
  sablier: "hourglass",
  cadeau: "gift",
  recommencer: "rotate-ccw",
  synchroniser: "refresh-cw",
  commande: "clipboard-list",
  calendrier: "calendar",
  deballer: "package-open",
  passage: "footprints",
  fermer: "x",
  oeil: "eye",
  oeilBarre: "eye-off",
  reseau: "wifi",
  reseauCoupe: "wifi-off",
  enLigne: "globe",
  poste: "monitor",
  local: "hard-drive",
  arret: "circle-stop",
  marche: "circle-check",
  erreur: "circle-x",
  argent: "coins",
  facture: "receipt-text",
  carte: "credit-card",
  reglages: "settings",
  cle: "key-round",
  telephone: "smartphone",
  envoyer: "send",
  sauvegarde: "save",
  personne: "user",
  transferer: "repeat",
  mouvements: "arrow-left-right",
  rechercher: "search",
  modifier: "pencil",
  supprimer: "trash-2",
  recevoir: "package-check",
  recette: "flask-conical",
  dossier: "folder",
  dossierOuvert: "folder-open",
  laissezPasser: "ticket",
  retour: "undo-2",
  trophee: "trophy",
  balance: "scale",
  aide: "circle-question-mark",
  options: "puzzle",
  ordinateur: "laptop",
  liste: "list",
  lier: "link",
  couper: "scissors",
  dormant: "moon",
  ajouter: "plus",
  retirer: "minus",
  diagramme: "chart-column",
  monter: "arrow-up",
  descendre: "arrow-down",
  telecharger: "download",
  document: "file-text",
  etoile: "star",
  banque: "landmark",
  imprimer: "printer",
  demarrer: "play",
  bouclier: "shield-check",
  appeler: "phone",
  patron: "crown",
  vendeur: "briefcase",
  photo: "camera",
  deverrouiller: "lock-open",
  grandLivre: "library",
  copier: "copy",
  depot: "warehouse",
  hasard: "dices",
  eclair: "zap",
  fabrication: "factory",
  mesure: "ruler",
  palette: "palette",
  sac: "shopping-bag",
  marquePage: "bookmark",
  apercu: "compass",
  batterie: "battery-charging",
  soleil: "sun",
  panier: "shopping-basket",
  point: "circle",
  bouee: "life-buoy",
  lieu: "map-pin",
  infini: "infinity",
  coche: "check",
  partager: "share-2",
};

const dossier = process.argv[2];
if (!dossier) {
  console.error("Usage : node partage/icones/generer.mjs <dossier des icônes lucide-static>");
  process.exit(1);
}
const lignes = Object.entries(NOMS).map(([nom, lucide]) => {
  const svg = readFileSync(join(dossier, `${lucide}.svg`), "utf-8").replace(/<!--[\s\S]*?-->/g, "");
  const dessin = svg
    .slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.lastIndexOf("</svg>"))
    .replace(/\s*\n\s*/g, "")
    .replace(/ \/>/g, "/>")
    .trim();
  return `  ${nom}: '${dessin}',`;
});

const contenu = `// Fichier généré par partage/icones/generer.mjs : ne pas le modifier à la main.
// Dessins Lucide (https://lucide.dev), licence ISC.
const DESSINS = {
${lignes.join("\n")}
} as const;

export type NomIcone = keyof typeof DESSINS;

/** Icône de l'application : prend la couleur et la taille du texte autour (voir partage/styles/apparence.css). */
export default function Icone({ nom, className }: { nom: NomIcone; className?: string }) {
  return (
    <svg
      className={className ? \`icone \${className}\` : "icone"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: DESSINS[nom] }}
    />
  );
}
`;
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), "../composants/Icone.tsx"), contenu);
console.log(`✓ ${lignes.length} icônes`);
