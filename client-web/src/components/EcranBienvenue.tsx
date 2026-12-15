import { useEffect, useState } from "react";

import logoNafaBoutik from "../assets/logo-nafa-boutik.svg";

declare const __VERSION_APP__: string;

/** Durée d'affichage avant le fondu, puis durée du fondu (ms). */
const DUREE_AFFICHAGE = 1500;
const DUREE_FONDU = 350;

/**
 * Écran de bienvenue à l'ouverture de l'application (2026-12-13) : nom de la
 * boutique (gardé sur l'appareil depuis la dernière connexion), « Gestion
 * Stock » et la version, pendant ~1,5 s, puis fondu. Une seule fois par
 * ouverture (pas en changeant de page, ni après « Verrouiller ») ; un clic ou
 * une touche le ferme tout de suite. L'appli se charge derrière pendant ce
 * temps : il n'ajoute presque pas d'attente.
 */
export default function EcranBienvenue() {
  const [etat, setEtat] = useState<"visible" | "fondu" | "parti">(() =>
    sessionStorage.getItem("gs_bienvenue_vue") ? "parti" : "visible",
  );
  const nomBoutique = localStorage.getItem("gs_nom_boutique") ?? "";

  useEffect(() => {
    if (etat === "parti") return;
    sessionStorage.setItem("gs_bienvenue_vue", "1");
    if (etat === "visible") {
      const minuteur = window.setTimeout(() => setEtat("fondu"), DUREE_AFFICHAGE);
      const fermer = () => setEtat("fondu");
      window.addEventListener("keydown", fermer);
      return () => {
        window.clearTimeout(minuteur);
        window.removeEventListener("keydown", fermer);
      };
    }
    const minuteur = window.setTimeout(() => setEtat("parti"), DUREE_FONDU);
    return () => window.clearTimeout(minuteur);
  }, [etat]);

  if (etat === "parti") return null;

  return (
    <div
      className={`ecran-bienvenue${etat === "fondu" ? " ecran-bienvenue--fondu" : ""}`}
      role="status"
      aria-live="polite"
      onClick={() => setEtat("fondu")}
    >
      <div className="ecran-bienvenue-contenu">
        <img className="ecran-bienvenue-logo" src={logoNafaBoutik} alt="Nafa Boutik" />
        <p className="ecran-bienvenue-salut">Bienvenue</p>
        {nomBoutique && <h1 className="ecran-bienvenue-boutique">{nomBoutique}</h1>}
        <p className="ecran-bienvenue-appli">Nafa Boutik · version {__VERSION_APP__}</p>
        <span className="ecran-bienvenue-chargement" aria-hidden="true">
          <span />
        </span>
      </div>
    </div>
  );
}
