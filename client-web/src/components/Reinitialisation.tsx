import { useEffect, useState } from "react";

import { api } from "../api";
import type { Session } from "../api";
import { lireConfigReseau } from "../services/reseauConfig";
import Icone from "./Icone";

/**
 * Réinitialisation de la boutique (docs/plan_reinitialisation_boutique.md) : la fenêtre
 * du Patron (Réglages) et le bandeau d'information affiché après coup.
 * Même fichier dans client-electron/src/components/Reinitialisation.tsx.
 */

type Niveau = "activite" | "tout";

/** Posés avant de recharger l'appli (voir SynchroContext et le service réseau). */
const CLE_FAITE = "gs_reinitialisation_faite";
const CLE_SUIVIE = "gs_reinitialisation_suivie";

const NIVEAUX: { cle: Niveau; titre: string; efface: string[]; garde: string[] }[] = [
  {
    cle: "activite",
    titre: "Effacer l'activité",
    efface: [
      "Ventes, commandes clients, achats et réceptions",
      "Stock et mouvements de stock, pertes, inventaires",
      "Caisse, dépenses, transferts, clôtures",
      "Crédits clients, dettes fournisseurs, comptes clients/fournisseurs",
      "Comptabilité, notifications et messages",
    ],
    garde: ["Articles et prix", "Clients et fournisseurs", "Dépôts", "Employés et rôles", "Réglages"],
  },
  {
    cle: "tout",
    titre: "Tout effacer (boutique comme neuve)",
    efface: [
      "Toute l'activité (comme ci-dessus)",
      "Articles, catégories, unités, recettes",
      "Clients et fournisseurs",
      "Employés et rôles ajoutés, dépôts sauf le premier",
      "Réglages",
    ],
    garde: ["Nom, infos et logo de la boutique", "Abonnement et options", "Le ou les comptes Patron", "Le premier dépôt"],
  },
];

function dateHeure(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

export function ModaleReinitialisation({ session, onFermer }: { session: Session; onFermer: () => void }) {
  const [niveau, setNiveau] = useState<Niveau | null>(null);
  const [compris, setCompris] = useState(false);
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [role, setRole] = useState<"seul" | "principal" | "caisse">("seul");
  const [attente, setAttente] = useState<string | null>(null);
  const [termine, setTermine] = useState<{ copie: string | null } | null>(null);

  useEffect(() => {
    setRole(lireConfigReseau().role);
    api.reinitialisation
      .etat(session.boutiqueId)
      .then((e) => setAttente(e.attente ? e.attente.date : null))
      .catch(() => {});
  }, [session.boutiqueId]);

  async function confirmer(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (!niveau || !compris || !motDePasse) return;
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await api.reinitialisation.reinitialiser(session, niveau, motDePasse);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setTermine({ copie: resultat.resultat.copie });
    } finally {
      setEnCours(false);
    }
  }

  function terminer() {
    // Plus aucun écran ne doit montrer les anciennes données : l'appli se rouvre.
    sessionStorage.setItem(CLE_FAITE, "1");
    window.location.reload();
  }

  const choisi = NIVEAUX.find((n) => n.cle === niveau);

  return (
    <div className="fond-modale" onClick={termine ? undefined : onFermer}>
      <div className="modale-selection-produits modale-reinitialisation" onClick={(e) => e.stopPropagation()}>
        <div className="modale-entete">
          <h3>Réinitialiser la boutique</h3>
          {!termine && (
            <button type="button" className="lien bouton-retour" onClick={onFermer}>
              ← Retour
            </button>
          )}
        </div>

        {termine ? (
          <div className="reinit-termine">
            <p className="reinit-titre-ok">La boutique a été réinitialisée sur cet appareil.</p>
            {termine.copie ? (
              <p>
                Une copie des anciennes données a été faite avant d'effacer : <strong>{termine.copie}</strong>
              </p>
            ) : (
              <p>Aucune copie n'a pu être faite sur cet appareil.</p>
            )}
            {session.synchroAutorisee && (
              <p>
                Le serveur et vos autres appareils seront réinitialisés à la prochaine synchronisation de cet appareil
                (dès qu'il a internet).
              </p>
            )}
            {role === "principal" && <p>Les caisses branchées s'effaceront à leur prochain échange avec ce poste.</p>}
            <button type="button" className="bouton-primaire" onClick={terminer}>
              Continuer
            </button>
          </div>
        ) : role === "caisse" ? (
          <p className="message-erreur">
            Cet appareil est une caisse branchée au poste principal : la boutique ne peut être réinitialisée que depuis
            le poste principal.
          </p>
        ) : (
          <form className="reinit-formulaire" onSubmit={confirmer}>
            <p className="note-aide">
              Efface les données de la boutique pour repartir de zéro. Une copie de toutes les données est faite avant
              d'effacer. <strong>C'est définitif</strong> : les données effacées ne reviennent pas toutes seules.
            </p>
            {attente && (
              <p className="reinit-alerte">
                Une réinitialisation faite le {dateHeure(attente)} attend encore d'être envoyée au serveur.
              </p>
            )}

            <div className="reinit-niveaux" role="radiogroup" aria-label="Que faut-il effacer ?">
              {NIVEAUX.map((n) => (
                <button
                  key={n.cle}
                  type="button"
                  role="radio"
                  aria-checked={niveau === n.cle}
                  className={`reinit-niveau${niveau === n.cle ? " actif" : ""}${n.cle === "tout" ? " reinit-niveau-tout" : ""}`}
                  onClick={() => setNiveau(n.cle)}
                >
                  <span className="reinit-niveau-titre">{n.titre}</span>
                  <span className="reinit-liste reinit-liste-efface">
                    <strong>Effacé :</strong>
                    {n.efface.map((e) => (
                      <span key={e}>✕ {e}</span>
                    ))}
                  </span>
                  <span className="reinit-liste reinit-liste-garde">
                    <strong>Gardé :</strong>
                    {n.garde.map((g) => (
                      <span key={g}>✓ {g}</span>
                    ))}
                  </span>
                </button>
              ))}
            </div>

            {choisi && (
              <>
                <ul className="reinit-avertissements">
                  {session.synchroAutorisee && (
                    <li>
                      Le serveur et vos autres appareils (téléphone, autres postes) seront réinitialisés eux aussi, dès que
                      cet appareil aura internet. <strong>Les ventes faites sur un autre appareil en attendant seront
                      effacées.</strong>
                    </li>
                  )}
                  {role === "principal" && <li>Les caisses branchées à ce poste s'effaceront aussi.</li>}
                  {choisi.cle === "tout" && (
                    <li>Les employés ne pourront plus se connecter : il faudra recréer leurs comptes.</li>
                  )}
                </ul>
                <label className="reinit-compris">
                  <input type="checkbox" checked={compris} onChange={(e) => setCompris(e.target.checked)} />
                  J'ai compris : « {choisi.titre} » est définitif.
                </label>
                <label>
                  Mot de passe du Patron ({session.username})
                  <input
                    type="password"
                    value={motDePasse}
                    onChange={(e) => setMotDePasse(e.target.value)}
                    autoComplete="current-password"
                  />
                </label>
                {erreur && <div className="message-erreur">{erreur}</div>}
                <button type="submit" className="bouton-danger" disabled={!compris || !motDePasse || enCours}>
                  {enCours ? "Réinitialisation…" : `Réinitialiser : ${choisi.titre}`}
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

/**
 * Après le rechargement de l'appli : dit ce qui vient de se passer. Et tant qu'une
 * réinitialisation faite ici n'est pas arrivée au serveur, le rappelle.
 */
export function BandeauReinitialisation({ session }: { session: Session }) {
  const [message, setMessage] = useState<string | null>(() => {
    if (sessionStorage.getItem(CLE_SUIVIE)) {
      return "La boutique a été réinitialisée par le Patron sur un autre appareil : cet appareil a été effacé et a rechargé les données à jour.";
    }
    if (sessionStorage.getItem(CLE_FAITE)) return "La boutique a été réinitialisée.";
    return null;
  });
  const [attente, setAttente] = useState(false);

  useEffect(() => {
    if (!session.synchroAutorisee) return;
    const verifier = () =>
      api.reinitialisation
        .etat(session.boutiqueId)
        .then((e) => setAttente(!!e.attente))
        .catch(() => {});
    verifier();
    const minuteur = setInterval(verifier, 30000);
    return () => clearInterval(minuteur);
  }, [session.boutiqueId, session.synchroAutorisee]);

  function fermer() {
    sessionStorage.removeItem(CLE_SUIVIE);
    sessionStorage.removeItem(CLE_FAITE);
    setMessage(null);
  }

  if (!message && !attente) return null;
  return (
    <>
      {message && (
        <div className="bandeau-abonnement bandeau-abonnement--essai" role="status">
          <span className="bandeau-abonnement-icone"><Icone nom="recommencer" /></span>
          <span className="bandeau-abonnement-texte">{message}</span>
          <button type="button" className="lien-icone bandeau-abonnement-fermer" onClick={fermer} aria-label="Fermer">
            <Icone nom="fermer" />
          </button>
        </div>
      )}
      {attente && (
        <div className="bandeau-abonnement bandeau-abonnement--bientot" role="status">
          <span className="bandeau-abonnement-icone"><Icone nom="sablier" /></span>
          <span className="bandeau-abonnement-texte">
            Réinitialisation pas encore envoyée au serveur : connectez cet appareil à internet pour que le serveur et vos
            autres appareils soient réinitialisés aussi.
          </span>
        </div>
      )}
    </>
  );
}
