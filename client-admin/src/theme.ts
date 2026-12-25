import { api } from "./api";

/**
 * Thème du site d'administration : les 8 thèmes de l'appli (même couleurs,
 * partage/styles/themes.css), attaché au COMPTE de l'admin sur le serveur
 * (administration.PreferencesAdmin) pour le retrouver sur tous ses appareils.
 * Le navigateur en garde une copie seulement pour l'appliquer dès le
 * chargement, avant la réponse du serveur (pas de flash du thème par défaut).
 */
export type Theme = "nafa" | "clair" | "sombre" | "nuit" | "orange" | "vert" | "bleu" | "gris";

export const THEMES: { valeur: Theme; libelle: string }[] = [
  { valeur: "nafa", libelle: "Nafa" },
  { valeur: "clair", libelle: "Clair" },
  { valeur: "sombre", libelle: "Sombre" },
  { valeur: "nuit", libelle: "Nuit" },
  { valeur: "orange", libelle: "Orange" },
  { valeur: "vert", libelle: "Vert" },
  { valeur: "bleu", libelle: "Bleu" },
  { valeur: "gris", libelle: "Gris" },
];

const CLE = "gs_admin_theme";

function valide(valeur: unknown): valeur is Theme {
  return THEMES.some((t) => t.valeur === valeur);
}

export function appliquerTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(CLE, theme);
  } catch {
    // stockage indisponible : le thème vaut pour cette page seulement
  }
}

/** Au démarrage, avant le premier rendu : dernier thème connu dans ce navigateur. */
export function initialiserTheme() {
  let enregistre: string | null = null;
  try {
    enregistre = localStorage.getItem(CLE);
  } catch {
    enregistre = null;
  }
  appliquerTheme(valide(enregistre) ? enregistre : "nafa");
}

/** Thème du compte (reçu avec /admin/moi/). */
export function appliquerThemeDuCompte(theme: unknown) {
  if (valide(theme)) appliquerTheme(theme);
}

/** Choix de l'admin : appliqué tout de suite, puis enregistré sur son compte. */
export async function choisirTheme(theme: Theme): Promise<void> {
  appliquerTheme(theme);
  await api("/admin/moi/theme/", { method: "POST", body: JSON.stringify({ theme }) });
}
