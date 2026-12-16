import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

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
    "Installez par-dessus la version actuelle, sans la désinstaller : vos données restent sur l'ordinateur.",
  ],
  mac: [
    "Cliquez sur « Télécharger » : le fichier .dmg s'enregistre dans Téléchargements.",
    "Fermez Nafa Boutik, ouvrez le fichier et glissez l'appli dans Applications (remplacer l'ancienne).",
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

/** Réglages → carte « Mises à jour » (et « Voir les nouveautés » du bandeau). */
export function ModaleMisesAJour({ session, onFermer }: { session: Session; onFermer: () => void }) {
  const voit = useVoitMisesAJour(session);
  const { info, erreur, enCours, verifier, verifieeA } = useMiseAJour(voit);
  const version = info?.derniere ?? null;
  const disponible = !!info?.disponible && !!version;
  const nouveautes = (version?.nouveautes ?? "")
    .split("\n")
    .map((l) => l.replace(/^[-•*\s]+/, "").trim())
    .filter(Boolean);
  const aide = AIDE_INSTALLATION[info?.plateforme ?? ""] ?? [];
  const etat = erreur && !info ? "hors-ligne" : disponible ? (version!.importante ? "importante" : "disponible") : info ? "a-jour" : "attente";

  return createPortal(
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <div className="modale-entete">
          <h3>Mises à jour</h3>
          <button type="button" className="lien bouton-retour" onClick={onFermer}>
            ← Retour
          </button>
        </div>
        <div className="modale-corps corps-infos-boutique">
          <section className={`etat-mise-a-jour etat-mise-a-jour--${etat}`}>
            <span className="icone-etat-mise-a-jour" aria-hidden="true">
              {etat === "a-jour" ? (
                <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              ) : etat === "hors-ligne" ? (
                <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M12 8v5M12 16.5h.01" />
                  <circle cx="12" cy="12" r="9" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 16V4M6.5 9.5L12 4l5.5 5.5M4.5 20h15" />
                </svg>
              )}
            </span>
            <div className="texte-etat-mise-a-jour">
              <h4>
                {etat === "a-jour"
                  ? "Votre application est à jour"
                  : etat === "importante"
                    ? `Mise à jour importante : version ${version!.numero}`
                    : etat === "disponible"
                      ? `Nouvelle version disponible : ${version!.numero}`
                      : etat === "hors-ligne"
                        ? "Vérification impossible"
                        : "Vérification en cours…"}
              </h4>
              <p>
                {etat === "a-jour"
                  ? `Vous utilisez la dernière version (${info!.installee}).`
                  : etat === "hors-ligne"
                    ? "Pas de connexion au serveur. L'application continue de fonctionner normalement ; réessayez plus tard."
                    : disponible
                      ? `Publiée le ${new Date(version!.date).toLocaleDateString("fr-FR")}${
                          version!.taille ? ` · ${taille(version!.taille)}` : ""
                        }. Installez-la quand vous voulez : l'application continue de fonctionner sans elle.`
                      : "Recherche de la dernière version…"}
              </p>
            </div>
            {disponible && (
              <button
                type="button"
                className="bouton-primaire bouton-telecharger-version"
                disabled={!version!.fichier_present}
                title={version!.fichier_present ? undefined : "Fichier pas encore disponible sur le serveur"}
                onClick={() => acces.ouvrirLien(version!.url_telechargement)}
              >
                Télécharger
              </button>
            )}
          </section>

          <dl className="statut-activation statut-trois">
            <div>
              <dt>Version installée</dt>
              <dd>{info?.installee ?? "—"}</dd>
            </div>
            <div>
              <dt>Dernière version publiée</dt>
              <dd>{version ? version.numero : info ? "Aucune" : "—"}</dd>
            </div>
            <div>
              <dt>Dernière vérification</dt>
              <dd className="valeur-verification">
                <span>
                  {verifieeA
                    ? new Date(verifieeA).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })
                    : "—"}
                </span>
                <button type="button" className="bouton-fiche" onClick={() => verifier(true)} disabled={enCours}>
                  {enCours ? "Vérification…" : "Vérifier maintenant"}
                </button>
              </dd>
            </div>
          </dl>

          {disponible && nouveautes.length > 0 && (
            <section className="section-formulaire-boutique">
              <h4 className="entete-section-boutique">Nouveautés de la version {version!.numero}</h4>
              <ul className="liste-nouveautes">
                {nouveautes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </section>
          )}

          {disponible && aide.length > 0 && (
            <section className="bloc-options-tarif">
              <h5>Comment installer</h5>
              <ol className="guide-renouvellement">
                {aide.map((etape, i) => (
                  <li key={i}>
                    <span className="numero-guide">{i + 1}</span>
                    <div>
                      <span>{etape}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <p className="note-aide note-bas-mises-a-jour">
            Les mises à jour ne sont jamais obligatoires. Vos ventes, votre stock et vos clients restent sur l'appareil
            quand vous installez une nouvelle version par-dessus l'ancienne.
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
