/**
 * Photo d'article : l'image choisie (fichier du PC, ou photo prise avec le
 * téléphone) est réduite et compressée ICI, avant d'être enregistrée — deux
 * tailles en texte (data URL JPEG) qui voyagent comme le reste de l'article
 * (synchro, réseau local, sauvegarde) :
 *  - `vignette` : carré de 96 px recadré au centre (~3 Ko), pour les listes et la caisse ;
 *  - `photoGrande` : 480 px au plus sur le grand côté (~30 Ko), pour la fiche.
 * Limites revérifiées par le moteur et le serveur (core/images.py).
 */
export interface PhotoArticle {
  vignette: string;
  photoGrande: string;
}

const COTE_VIGNETTE = 96;
const COTE_GRANDE = 480;
const LIMITE_VIGNETTE = 30_000;
const LIMITE_GRANDE = 300_000;

export class ErreurPhoto extends Error {}

function chargerImage(fichier: File): Promise<HTMLImageElement> {
  return new Promise((resoudre, rejeter) => {
    const url = URL.createObjectURL(fichier);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resoudre(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      rejeter(new ErreurPhoto("Cette image ne peut pas être lue. Choisissez une photo JPEG ou PNG."));
    };
    image.src = url;
  });
}

/** Dessine l'image (zone source sx, sy, sl, sh) dans un canevas l × h, en JPEG, sous la limite. */
function versJpeg(
  image: HTMLImageElement,
  source: [number, number, number, number],
  largeur: number,
  hauteur: number,
  limite: number,
): string {
  const canevas = document.createElement("canvas");
  canevas.width = largeur;
  canevas.height = hauteur;
  const contexte = canevas.getContext("2d");
  if (!contexte) throw new ErreurPhoto("Impossible de préparer la photo sur cet appareil.");
  // Fond blanc : une image PNG transparente ne devient pas noire en JPEG.
  contexte.fillStyle = "#ffffff";
  contexte.fillRect(0, 0, largeur, hauteur);
  contexte.drawImage(image, ...source, 0, 0, largeur, hauteur);
  for (const qualite of [0.8, 0.7, 0.6, 0.5, 0.4]) {
    const donnees = canevas.toDataURL("image/jpeg", qualite);
    if (donnees.length <= limite) return donnees;
  }
  throw new ErreurPhoto("Photo trop lourde, même compressée.");
}

export async function preparerPhoto(fichier: File): Promise<PhotoArticle> {
  if (!fichier.type.startsWith("image/")) throw new ErreurPhoto("Choisissez une image (photo JPEG ou PNG).");
  const image = await chargerImage(fichier);
  const { naturalWidth: l, naturalHeight: h } = image;
  if (!l || !h) throw new ErreurPhoto("Cette image est vide.");

  // Vignette : carré central.
  const cote = Math.min(l, h);
  const vignette = versJpeg(
    image,
    [(l - cote) / 2, (h - cote) / 2, cote, cote],
    COTE_VIGNETTE,
    COTE_VIGNETTE,
    LIMITE_VIGNETTE,
  );
  // Grande : image entière, réduite (jamais agrandie).
  const echelle = Math.min(1, COTE_GRANDE / Math.max(l, h));
  const photoGrande = versJpeg(
    image,
    [0, 0, l, h],
    Math.max(1, Math.round(l * echelle)),
    Math.max(1, Math.round(h * echelle)),
    LIMITE_GRANDE,
  );
  return { vignette, photoGrande };
}
