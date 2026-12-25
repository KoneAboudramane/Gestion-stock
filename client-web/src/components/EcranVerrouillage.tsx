import { useEffect, useState } from "react";

import logoNafaBoutik from "../assets/logo-nafa-boutik.svg";
import { useLogoBoutique } from "../contexts/LogoContext";
import { useNomBoutique } from "../contexts/NomBoutiqueContext";
import { ecranVeilleActif } from "../lib/ecranVeille";

import { api } from "../api";
import type { Session } from "../api";
import Icone from "./Icone";

/**
 * Écran de verrouillage automatique (voir hooks/useInactivite.ts et
 * contexts/VerrouillageContext.tsx) : superposé à Shell sans le démonter, pour
 * garder l'écran/le panier en cours intacts. Se déverrouille avec le mot de
 * passe de l'utilisateur déjà connecté (api.auth.connexion réévalue les
 * identifiants sans rien changer d'autre — en ligne comme hors-ligne).
 */

// Ralentit les essais successifs de mot de passe (le compteur repart à zéro à
// chaque nouveau verrouillage puisque ce composant est démonté au déverrouillage).
function calculerPauseSecondes(echecs: number): number {
  if (echecs >= 8) return 60;
  if (echecs >= 5) return 30;
  if (echecs >= 3) return 10;
  return 0;
}

// Sans saisie pendant ce délai, le formulaire repasse en écran de veille.
const RETOUR_VEILLE_MS = 30_000;

// Épaisseur du nom en 3D : copies empilées en profondeur (voir .veille-nom-couche).
const COUCHES_NOM_3D = 12;

function deuxChiffres(n: number): string {
  return String(n).padStart(2, "0");
}

function formaterDate(d: Date): string {
  const texte = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

export default function EcranVerrouillage({
  session,
  onDeverrouille,
  onDeconnexion,
}: {
  session: Session;
  onDeverrouille: (session: Session) => void;
  onDeconnexion: () => void;
}) {
  const [password, setPassword] = useState("");
  const [afficherMotDePasse, setAfficherMotDePasse] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [echecs, setEchecs] = useState(0);
  const [pauseRestante, setPauseRestante] = useState(0);
  const veilleActivee = ecranVeilleActif();
  const [enVeille, setEnVeille] = useState(veilleActivee);
  const [maintenant, setMaintenant] = useState(() => new Date());
  const logoBoutique = useLogoBoutique();
  const nomBoutique = useNomBoutique() || session.boutiqueNom;

  // Horloge : rafraîchie toutes les 10 s (seules les minutes sont affichées).
  useEffect(() => {
    if (!enVeille) return;
    setMaintenant(new Date());
    const minuteur = setInterval(() => setMaintenant(new Date()), 10_000);
    return () => clearInterval(minuteur);
  }, [enVeille]);

  // Un clic ou une touche réveille l'écran ; une lettre tapée commence le mot de passe.
  useEffect(() => {
    if (!enVeille) return;
    function reveiller(e: KeyboardEvent) {
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setPassword(e.key);
      }
      setEnVeille(false);
    }
    window.addEventListener("keydown", reveiller);
    return () => window.removeEventListener("keydown", reveiller);
  }, [enVeille]);

  // Retour en veille si personne ne tape (le compteur repart à chaque saisie).
  useEffect(() => {
    if (!veilleActivee || enVeille || enCours || pauseRestante > 0 || erreur) return;
    const minuteur = setTimeout(() => {
      setPassword("");
      setEnVeille(true);
    }, RETOUR_VEILLE_MS);
    return () => clearTimeout(minuteur);
  }, [veilleActivee, enVeille, password, enCours, pauseRestante, erreur]);

  useEffect(() => {
    if (pauseRestante <= 0) return;
    const minuteur = setTimeout(() => setPauseRestante((v) => v - 1), 1000);
    return () => clearTimeout(minuteur);
  }, [pauseRestante]);

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (pauseRestante > 0) return;
    setErreur(null);
    setEnCours(true);
    try {
      const resultat = await api.auth.connexion(session.username, password);
      if (resultat.succes) {
        onDeverrouille(resultat.resultat);
        return;
      }
      const nouveauxEchecs = echecs + 1;
      setEchecs(nouveauxEchecs);
      const pause = calculerPauseSecondes(nouveauxEchecs);
      if (pause > 0) setPauseRestante(pause);
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
    }
  }

  if (enVeille) {
    return (
      <div
        className="ecran-verrouillage ecran-veille"
        role="button"
        tabIndex={0}
        aria-label="Écran de veille : touchez ou appuyez sur une touche pour déverrouiller"
        onClick={() => setEnVeille(false)}
      >
        <div className="veille-contenu">
          <img
            className={`veille-logo${logoBoutique ? "" : " veille-logo-defaut"}`}
            src={logoBoutique || logoNafaBoutik}
            alt=""
          />
          <div className="veille-nom-3d" role="heading" aria-level={1} aria-label={nomBoutique}>
            <div className="veille-nom-rotation">
              {Array.from({ length: COUCHES_NOM_3D }, (_, i) => (
                <span
                  key={i}
                  className={`veille-nom-couche${i === 0 ? " veille-nom-face" : ""}`}
                  style={{ "--couche": i } as React.CSSProperties}
                  aria-hidden="true"
                >
                  {nomBoutique}
                </span>
              ))}
            </div>
          </div>
          <div className="veille-heure">
            {deuxChiffres(maintenant.getHours())}
            <span className="veille-deux-points">:</span>
            {deuxChiffres(maintenant.getMinutes())}
          </div>
          <div className="veille-date">{formaterDate(maintenant)}</div>
        </div>
        <div className="veille-indication"><Icone nom="verrou" /> Touchez l'écran ou appuyez sur une touche pour déverrouiller</div>
      </div>
    );
  }

  return (
    <div className="ecran-verrouillage">
      <form onSubmit={soumettre} className="carte-auth carte-verrouillage">
        <span className="icone-verrouillage" aria-hidden="true">
          <Icone nom="verrou" />
        </span>
        <h1>Session verrouillée</h1>
        <p className="sous-titre">
          {session.boutiqueNom} · {session.username}
        </p>
        {(erreur || pauseRestante > 0) && (
          <div className="message-erreur">
            {pauseRestante > 0 ? `Trop de tentatives. Réessayez dans ${pauseRestante} secondes.` : erreur}
          </div>
        )}
        <label>
          Mot de passe
          <div className="champ-mot-de-passe champ-avec-icone">
            <span className="icone-champ" aria-hidden="true">
              <Icone nom="verrou" />
            </span>
            <input
              type={afficherMotDePasse ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              required
              disabled={pauseRestante > 0}
            />
            <button
              type="button"
              className="bouton-afficher-mot-de-passe"
              onClick={() => setAfficherMotDePasse((v) => !v)}
              aria-label={afficherMotDePasse ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              tabIndex={-1}
            >
              <Icone nom={afficherMotDePasse ? "oeilBarre" : "oeil"} />
            </button>
          </div>
        </label>
        <button type="submit" disabled={enCours || pauseRestante > 0}>
          {pauseRestante > 0 ? `Patientez (${pauseRestante}s)` : enCours ? "Déverrouillage…" : "Déverrouiller"}
        </button>
        <button type="button" className="lien" onClick={onDeconnexion}>
          Se déconnecter
        </button>
      </form>
    </div>
  );
}
