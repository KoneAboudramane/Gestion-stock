import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import logoNafaBoutik from "../assets/logo-nafa-boutik.svg";

import { api } from "../api/client";
import type { InfoMiseAJour, Session } from "../api/client";

/** Port de client-web/src/components/MisesAJour.tsx : seul cet adaptateur diffère. */
const acces = {
  verifier: async (): Promise<InfoMiseAJour | null> => {
    const r = await api.systeme.verifierMiseAJour();
    if (!r.succes) throw new Error(r.message);
    return r.resultat;
  },
  parametres: (boutiqueId: string) => api.reglages.listerParametres(boutiqueId),
  definirParametre: async (boutiqueId: string, cle: string, valeur: string) => {
    const r = await api.reglages.definirParametre(boutiqueId, cle, valeur);
    if (!r.succes) throw new Error(r.message);
  },
  ouvrirLien: (url: string) => {
    void api.systeme.ouvrirExterne(url);
  },
};

/**
 * Nouvelle version des applis (site d'administration → Versions) : signalée au
 * Patron — et aux autres si le Patron l'a choisi (Réglages → Paramètres) —,
 * qui la télécharge s'il veut. Rien n'est jamais bloqué, même sans internet.
 */

export const CLE_PARAMETRE_MAJ_VISIBLE_TOUS = "maj_visible_tous";
const CLE_IGNOREE = "nafa_maj_ignoree";
const INTERVALLE_MS = 6 * 60 * 60 * 1000;

let derniereVerification: { quand: number; resultat: Promise<InfoMiseAJour | null> } | null = null;

/** Une seule demande au serveur par période, partagée par le bandeau et la carte de Réglages. */
function chargerMiseAJour(forcer = false): Promise<InfoMiseAJour | null> {
  if (!forcer && derniereVerification && Date.now() - derniereVerification.quand < INTERVALLE_MS) {
    return derniereVerification.resultat;
  }
  const resultat = acces.verifier();
  derniereVerification = { quand: Date.now(), resultat };
  resultat.catch(() => {
    derniereVerification = null; // hors ligne : on réessaiera à la prochaine ouverture
  });
  return resultat;
}

/** Qui voit les mises à jour : le Patron (réglages), les autres si « Montrer à tous » est coché. */
export function useVoitMisesAJour(session: Session): boolean {
  const patron = !!session.permissions.gerer_utilisateurs_reglages;
  const [visibleTous, setVisibleTous] = useState(false);
  useEffect(() => {
    if (patron) return;
    acces
      .parametres(session.boutiqueId)
      .then((ps) => setVisibleTous(ps.some((p) => p.cle === CLE_PARAMETRE_MAJ_VISIBLE_TOUS && p.valeur === "1")))
      .catch(() => setVisibleTous(false));
  }, [patron, session.boutiqueId]);
  return patron || visibleTous;
}

export function useMiseAJour(actif: boolean) {
  const [info, setInfo] = useState<InfoMiseAJour | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [verifieeA, setVerifieeA] = useState<number | null>(null);

  function verifier(forcer = false) {
    if (!actif) return;
    setEnCours(true);
    setErreur(null);
    chargerMiseAJour(forcer)
      .then((resultat) => {
        setInfo(resultat);
        setVerifieeA(derniereVerification?.quand ?? Date.now());
      })
      .catch((e) => setErreur(e instanceof Error ? e.message : "Vérification impossible."))
      .finally(() => setEnCours(false));
  }

  useEffect(() => {
    verifier();
    if (!actif) return;
    const minuteur = setInterval(() => verifier(), INTERVALLE_MS);
    return () => clearInterval(minuteur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif]);

  return { info, erreur, enCours, verifier, verifieeA };
}

function taille(octets: number): string {
  if (!octets) return "";
  if (octets < 1024 * 1024) return `${Math.max(1, Math.round(octets / 1024))} Ko`;
  return `${(octets / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}

const AIDE_INSTALLATION: Record<string, string[]> = {
  windows: [
    "Cliquez sur « Télécharger » : le fichier d'installation s'enregistre dans Téléchargements.",
    "Fermez Nafa Boutik, puis ouvrez le fichier téléchargé et suivez l'installation.",
    "Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur « Informations complémentaires », puis « Exécuter quand même ».",
    "Installez par-dessus la version actuelle, sans la désinstaller : vos données restent sur l'ordinateur.",
  ],
  mac: [
    "Cliquez sur « Télécharger » : le fichier .dmg s'enregistre dans Téléchargements.",
    "Fermez Nafa Boutik, ouvrez le fichier et glissez l'appli dans Applications (remplacer l'ancienne).",
    "Si macOS refuse de l'ouvrir, faites un clic droit sur l'appli → « Ouvrir », puis confirmez « Ouvrir ».",
    "Vos données restent sur l'ordinateur.",
  ],
  android: [
    "Touchez « Télécharger » : le fichier .apk s'enregistre sur le téléphone.",
    "Ouvrez-le et acceptez l'installation (autorisez-la si le téléphone le demande).",
    "Installez par-dessus l'appli actuelle, sans la désinstaller : vos données restent sur le téléphone.",
  ],
};

/** Bandeau en haut de l'appli quand une nouvelle version est publiée. */
export function BandeauNouvelleVersion({ session }: { session: Session }) {
  const voit = useVoitMisesAJour(session);
  const { info } = useMiseAJour(voit);
  const [ignoree, setIgnoree] = useState(() => localStorage.getItem(CLE_IGNOREE));
  const [masqueSession, setMasqueSession] = useState(false);
  const [ouverte, setOuverte] = useState(false);

  const version = info?.disponible ? info.derniere : null;
  if (!voit || !version) return null;
  // Une version ordinaire peut être masquée jusqu'à la suivante ; une importante revient à chaque ouverture.
  const masque = version.importante ? masqueSession : masqueSession || ignoree === version.numero;

  return (
    <>
      {!masque && (
        <div className={`bandeau-nouvelle-version${version.importante ? " bandeau-nouvelle-version--importante" : ""}`}>
          <span>
            <strong>
              {version.importante ? "Mise à jour importante" : "Nouvelle version"} {version.numero}
            </strong>{" "}
            disponible (vous avez la {info!.installee}).
          </span>
          <div className="actions-bandeau-version">
            <button type="button" className="bouton-bandeau-version" onClick={() => setOuverte(true)}>
              Voir les nouveautés
            </button>
            <button
              type="button"
              className="fermer-bandeau-version"
              aria-label="Masquer"
              title={version.importante ? "Masquer jusqu'à la prochaine ouverture" : "Ne plus afficher pour cette version"}
              onClick={() => {
                setMasqueSession(true);
                if (!version.importante) {
                  localStorage.setItem(CLE_IGNOREE, version.numero);
                  setIgnoree(version.numero);
                }
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}
      {ouverte && <ModaleMisesAJour session={session} onFermer={() => setOuverte(false)} />}
    </>
  );
}

const NOMS_SYSTEMES: Record<string, string> = { windows: "Windows", mac: "macOS", android: "Android" };

function quandVerifie(instant: number): string {
  const d = new Date(instant);
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `aujourd'hui à ${heure}` : `le ${d.toLocaleDateString("fr-FR")} à ${heure}`;
}

/** Réglages → carte « Mises à jour » (et « Voir les nouveautés » du bandeau). */
export function ModaleMisesAJour({ session, onFermer }: { session: Session; onFermer: () => void }) {
  const patron = !!session.permissions.gerer_utilisateurs_reglages;
  const voit = useVoitMisesAJour(session);
  const { info, erreur, enCours, verifier, verifieeA } = useMiseAJour(voit);
  const [aideOuverte, setAideOuverte] = useState(false);

  // « Prévenir aussi les autres utilisateurs » : même paramètre que Réglages → Paramètres.
  const [tous, setTous] = useState<boolean | null>(null);
  const [enregistrementTous, setEnregistrementTous] = useState(false);
  const [erreurTous, setErreurTous] = useState<string | null>(null);
  useEffect(() => {
    if (!patron) return;
    acces
      .parametres(session.boutiqueId)
      .then((ps) => setTous(ps.some((p) => p.cle === CLE_PARAMETRE_MAJ_VISIBLE_TOUS && p.valeur === "1")))
      .catch(() => setTous(false));
  }, [patron, session.boutiqueId]);
  async function changerTous(actif: boolean) {
    setEnregistrementTous(true);
    setErreurTous(null);
    try {
      await acces.definirParametre(session.boutiqueId, CLE_PARAMETRE_MAJ_VISIBLE_TOUS, actif ? "1" : "0");
      setTous(actif);
    } catch (e) {
      setErreurTous(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setEnregistrementTous(false);
    }
  }

  const version = info?.derniere ?? null;
  const disponible = !!info?.disponible && !!version;
  const nouveautes = (version?.nouveautes ?? "")
    .split("\n")
    .map((l) => l.replace(/^[-•*\s]+/, "").trim())
    .filter(Boolean);
  const aide = AIDE_INSTALLATION[info?.plateforme ?? ""] ?? [];
  const etat = disponible ? (version!.importante ? "importante" : "disponible") : info ? "a-jour" : erreur ? "hors-ligne" : "attente";
  const systeme = NOMS_SYSTEMES[info?.plateforme ?? ""] ?? "";

  const details = disponible
    ? [
        `Version ${version!.numero}`,
        `publiée le ${new Date(version!.date).toLocaleDateString("fr-FR")}`,
        version!.taille ? taille(version!.taille) : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return createPortal(
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <div className="modale-entete">
          <h3>Mises à jour</h3>
          <button type="button" className="lien bouton-retour" onClick={onFermer}>
            ← Retour
          </button>
        </div>
        <div className="modale-corps">
          <div className="page-mises-a-jour">
            <header className="identite-appli">
              <img src={logoNafaBoutik} alt="" className="logo-identite-appli" />
              <div>
                <h4>Nafa Boutik</h4>
                <p>
                  Version {info?.installee ?? "…"}
                  {systeme ? ` · ${systeme}` : ""}
                </p>
              </div>
            </header>

            <section className="ligne-etat-maj">
              <span className={`pastille-etat-maj pastille-etat-maj--${etat}`} aria-hidden="true" />
              <div className="texte-etat-maj">
                <strong>
                  {etat === "a-jour"
                    ? "Votre application est à jour"
                    : etat === "importante"
                      ? "Une mise à jour importante est disponible"
                      : etat === "disponible"
                        ? "Une nouvelle version est disponible"
                        : etat === "hors-ligne"
                          ? "Impossible de vérifier pour l'instant"
                          : "Recherche de mises à jour…"}
                </strong>
                <span>
                  {etat === "a-jour"
                    ? "Vous utilisez la dernière version publiée."
                    : etat === "hors-ligne"
                      ? "Pas de connexion au serveur. L'application fonctionne normalement."
                      : disponible
                        ? details
                        : "Veuillez patienter."}
                </span>
              </div>
              {disponible ? (
                <button
                  type="button"
                  className="bouton-primaire bouton-action-maj"
                  disabled={!version!.fichier_present}
                  title={version!.fichier_present ? undefined : "Fichier pas encore disponible sur le serveur"}
                  onClick={() => acces.ouvrirLien(version!.url_telechargement)}
                >
                  Télécharger
                </button>
              ) : etat === "hors-ligne" ? (
                <button type="button" className="bouton-fiche bouton-action-maj" onClick={() => verifier(true)} disabled={enCours}>
                  {enCours ? "Vérification…" : "Réessayer"}
                </button>
              ) : null}
            </section>

            {disponible && (
              <section className="section-maj">
                <h5>Nouveautés de la version {version!.numero}</h5>
                {nouveautes.length > 0 ? (
                  <ul className="notes-version">
                    {nouveautes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="texte-discret-maj">Corrections et améliorations.</p>
                )}

                {aide.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="depliant-maj"
                      aria-expanded={aideOuverte}
                      onClick={() => setAideOuverte((o) => !o)}
                    >
                      <span className={`chevron-maj${aideOuverte ? " chevron-maj--ouvert" : ""}`} aria-hidden="true">
                        ▸
                      </span>
                      Comment installer ?
                    </button>
                    {aideOuverte && (
                      <ol className="etapes-maj">
                        {aide.map((etape, i) => (
                          <li key={i}>{etape}</li>
                        ))}
                      </ol>
                    )}
                  </>
                )}
              </section>
            )}

            {patron && (
              <section className="section-maj">
                <label className="option-maj">
                  <input
                    type="checkbox"
                    checked={!!tous}
                    disabled={tous === null || enregistrementTous}
                    onChange={(e) => changerTous(e.target.checked)}
                  />
                  <span>
                    <strong>Prévenir aussi les autres utilisateurs</strong>
                    <span>Par défaut, seul le Patron est prévenu des nouvelles versions.</span>
                  </span>
                </label>
                {erreurTous && <p className="message-erreur">{erreurTous}</p>}
              </section>
            )}

            <footer className="pied-maj">
              <span>
                {verifieeA ? `Dernière vérification : ${quandVerifie(verifieeA)}` : "Pas encore vérifié"}
                {" · "}Les mises à jour ne sont jamais obligatoires.
              </span>
              {etat !== "hors-ligne" && (
                <button type="button" className="bouton-fiche bouton-verifier-maj" onClick={() => verifier(true)} disabled={enCours}>
                  {enCours ? "Vérification…" : "Vérifier à nouveau"}
                </button>
              )}
            </footer>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
