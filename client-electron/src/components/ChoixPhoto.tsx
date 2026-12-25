import { useRef, useState } from "react";

import { ErreurPhoto, preparerPhoto, type PhotoArticle } from "../lib/photo";
import Icone from "./Icone";

/**
 * Photo d'un article ou d'une variante : cadre cliquable (📷 si vide) qui ouvre
 * le choix d'image — fichier sur le PC, appareil photo ou galerie sur le
 * téléphone. L'image est réduite et compressée avant d'être remontée (lib/photo.ts).
 * `heritee` : photo de l'article affichée en grisé tant que la variante n'a pas la sienne.
 */
export default function ChoixPhoto({
  photo,
  heritee,
  taille = "moyenne",
  libelle = "Photo",
  onChoisie,
  onRetiree,
  desactive = false,
}: {
  photo: string;
  heritee?: string;
  taille?: "petite" | "moyenne" | "grande";
  libelle?: string;
  onChoisie: (photo: PhotoArticle) => void | Promise<void>;
  onRetiree?: () => void | Promise<void>;
  desactive?: boolean;
}) {
  const champ = useRef<HTMLInputElement>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const affichee = photo || heritee || "";

  async function surFichier(evenement: React.ChangeEvent<HTMLInputElement>) {
    const fichier = evenement.target.files?.[0];
    evenement.target.value = ""; // pour pouvoir rechoisir le même fichier
    if (!fichier) return;
    setErreur(null);
    setEnCours(true);
    try {
      await onChoisie(await preparerPhoto(fichier));
    } catch (e) {
      setErreur(e instanceof ErreurPhoto || e instanceof Error ? e.message : "Photo impossible à utiliser.");
    } finally {
      setEnCours(false);
    }
  }

  async function retirer() {
    if (!onRetiree) return;
    setErreur(null);
    setEnCours(true);
    try {
      await onRetiree();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Photo impossible à retirer.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className={`choix-photo choix-photo--${taille}`}>
      <button
        type="button"
        className={`cadre-photo${affichee ? "" : " cadre-photo--vide"}${!photo && heritee ? " cadre-photo--heritee" : ""}`}
        onClick={() => champ.current?.click()}
        disabled={desactive || enCours}
        title={photo ? "Changer la photo" : heritee ? "Photo de l'article — cliquer pour en mettre une propre" : "Ajouter une photo"}
        aria-label={photo ? `${libelle} : changer` : `${libelle} : ajouter`}
      >
        {enCours ? <span className="cadre-photo-icone"><Icone nom="sablier" /></span> : affichee ? <img src={affichee} alt="" /> : <span className="cadre-photo-icone"><Icone nom="photo" /></span>}
      </button>
      {taille === "petite" && photo && onRetiree && (
        <button
          type="button"
          className="retirer-photo-petite"
          onClick={retirer}
          disabled={desactive || enCours}
          title="Retirer cette photo"
          aria-label={`${libelle} : retirer`}
        >
          <Icone nom="fermer" />
        </button>
      )}
      {taille !== "petite" && (
        <div className="actions-choix-photo">
          <button type="button" className="lien" onClick={() => champ.current?.click()} disabled={desactive || enCours}>
            {photo ? "Changer" : <><Icone nom="photo" /> Ajouter une photo</>}
          </button>
          {photo && onRetiree && (
            <button type="button" className="lien lien-danger" onClick={retirer} disabled={desactive || enCours}>
              Retirer
            </button>
          )}
        </div>
      )}
      {erreur && <div className="message-erreur">{erreur}</div>}
      <input ref={champ} type="file" accept="image/*" hidden onChange={surFichier} />
    </div>
  );
}

/** Vignette en lecture seule (listes, caisse) : rien si pas de photo, sauf `reserve` (garde la place). */
export function Vignette({ src, reserve = false, taille = 32 }: { src: string; reserve?: boolean; taille?: number }) {
  if (!src) return reserve ? <span className="vignette-article vignette-article--vide" style={{ width: taille, height: taille }} /> : null;
  return <img className="vignette-article" src={src} alt="" width={taille} height={taille} loading="lazy" />;
}

/** Photo en grand par-dessus l'écran (clic sur une vignette de tableau). */
export function ApercuPhoto({ src, titre, onFermer }: { src: string; titre?: string; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-confirmation apercu-photo" onClick={(e) => e.stopPropagation()}>
        {titre && <h3>{titre}</h3>}
        {src ? <img src={src} alt={titre ?? ""} /> : <p>Chargement…</p>}
        <div className="actions-formulaire">
          <button type="button" className="bouton-valider" onClick={onFermer} autoFocus>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Case « Photo » d'un tableau d'articles : vignette (clic = photo en grand,
 * chargée à la demande par `chargerGrande`), sinon 📷 pour en ajouter une
 * (`onAjouter`, seulement si on a le droit), sinon case vide. Un clic ici
 * n'ouvre jamais la ligne (fiche, modification).
 */
export function CellulePhoto({
  vignette,
  titre,
  chargerGrande,
  onAjouter,
  taille = 36,
}: {
  vignette: string;
  titre?: string;
  chargerGrande?: () => Promise<string> | string;
  onAjouter?: (photo: PhotoArticle) => void | Promise<void>;
  taille?: number;
}) {
  const [apercu, setApercu] = useState<string | null>(null);

  async function ouvrir(evenement: React.MouseEvent) {
    evenement.stopPropagation();
    setApercu("");
    try {
      setApercu((chargerGrande ? await chargerGrande() : "") || vignette);
    } catch {
      setApercu(vignette);
    }
  }

  return (
    <span className="cellule-photo" onClick={(e) => e.stopPropagation()}>
      {vignette ? (
        <button type="button" className="bouton-vignette" onClick={ouvrir} title="Voir la photo en grand">
          <img src={vignette} alt="" width={taille} height={taille} loading="lazy" />
        </button>
      ) : onAjouter ? (
        <ChoixPhoto photo="" taille="petite" libelle="Photo de l'article" onChoisie={onAjouter} />
      ) : (
        <span className="vignette-article vignette-article--vide" style={{ width: taille, height: taille }} />
      )}
      {apercu !== null && <ApercuPhoto src={apercu} titre={titre} onFermer={() => setApercu(null)} />}
    </span>
  );
}
