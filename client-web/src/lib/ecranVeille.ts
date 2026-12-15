const CLE_STOCKAGE = "gs_ecran_veille";

/**
 * Écran de veille sur la session verrouillée (logo, nom de la boutique, heure).
 * Préférence de l'appareil, comme le thème : stockée en local, pas synchronisée.
 * Activé par défaut.
 */
export function ecranVeilleActif(): boolean {
  return localStorage.getItem(CLE_STOCKAGE) !== "0";
}

export function definirEcranVeille(actif: boolean) {
  localStorage.setItem(CLE_STOCKAGE, actif ? "1" : "0");
}
