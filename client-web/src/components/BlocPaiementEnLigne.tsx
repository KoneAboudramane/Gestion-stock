import { useEffect, useRef, useState } from "react";

import type { ChoixPaiementEnLigne, EtatPaiementEnLigne, PaiementEnLigneResume } from "../api";
import Icone from "./Icone";

/**
 * « 💳 Payer en ligne » dans la fenêtre Abonnement (identique au bureau :
 * client-electron/src/components/BlocPaiementEnLigne.tsx, seul l'import des
 * types diffère). En 3 étapes : formule (ou option seule), durée,
 * récapitulatif avec la nouvelle date de fin. Le montant affiché vient du
 * serveur, qui le recalcule lui-même ; la page de paiement s'ouvre à part et
 * l'appli suit l'état du paiement jusqu'à la confirmation par le prestataire.
 */

const DUREES = [1, 3, 6, 12];
const INTERVALLE_SUIVI_MS = 5000;
const DUREE_SUIVI_MS = 15 * 60 * 1000;

export const FORMULES: Record<string, { nom: string; points: string[] }> = {
  essentiel: {
    nom: "Essentiel",
    points: ["Caisse et tickets", "Stock et dépôts", "Achats et fournisseurs", "Clients et crédits", "Rapports"],
  },
  pro: {
    nom: "Pro",
    points: [
      "Tout l'Essentiel",
      "En ligne : sauvegarde et accès partout",
      "Réseau : plusieurs caisses sans internet",
      "Mobile : l'appli sur téléphone",
    ],
  },
};

const OPERATEURS = ["Wave", "Orange Money", "MTN MoMo", "Moov Money"];

export interface AccesPaiementEnLigne {
  charger: () => Promise<EtatPaiementEnLigne>;
  ouvrir: (choix: ChoixPaiementEnLigne) => Promise<PaiementEnLigneResume>;
  statut: (reference: string) => Promise<PaiementEnLigneResume>;
  ouvrirLien: (url: string) => void;
}

function prix(valeur: string | number, devise: string): string {
  const nombre = Number(valeur).toLocaleString("fr-FR", { maximumFractionDigits: 0 });
  return `${nombre} ${devise === "XOF" ? "FCFA" : devise}`;
}

function dateCourte(d: Date | string | null): string {
  return d ? new Date(d).toLocaleDateString("fr-FR") : "";
}

/** Fin après paiement : la période part de la fin en cours si elle est à venir, sinon d'aujourd'hui (comme le serveur). */
function nouvelleFin(finActuelle: string | null | undefined, mois: number): Date {
  const maintenant = new Date();
  const depart = finActuelle && new Date(finActuelle) > maintenant ? new Date(finActuelle) : maintenant;
  const fin = new Date(depart);
  fin.setMonth(fin.getMonth() + mois);
  return fin;
}

export default function BlocPaiementEnLigne({
  acces,
  onReussi,
  ouvertAuDepart = false,
  finAbonnement = null,
  formuleInitiale,
}: {
  acces: AccesPaiementEnLigne;
  onReussi: () => void;
  /** Formulaire déjà déplié (carte « Payer en ligne » de la fenêtre Abonnement). */
  ouvertAuDepart?: boolean;
  /** Fin de l'abonnement en cours (null : sans limite ou inconnue), pour annoncer la nouvelle date. */
  finAbonnement?: string | null;
  /** Formule présélectionnée (bouton « Payer … » de la vue Tarifs). */
  formuleInitiale?: string;
}) {
  const [etat, setEtat] = useState<EtatPaiementEnLigne | null>(null);
  const [ouvert, setOuvert] = useState(ouvertAuDepart);
  const [option, setOption] = useState("");
  const [formule, setFormule] = useState("essentiel");
  const [duree, setDuree] = useState(1);
  const [moyen, setMoyen] = useState<"mobile_money" | "carte">("mobile_money");
  // Pré-rempli avec le téléphone du compte, mais modifiable : le patron peut payer depuis un autre numéro.
  const [numero, setNumero] = useState("");
  const [enCours, setEnCours] = useState<PaiementEnLigneResume | null>(null);
  const [resultat, setResultat] = useState<PaiementEnLigneResume | null>(null);
  const [finAnnoncee, setFinAnnoncee] = useState<Date | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const debutSuivi = useRef(0);

  useEffect(() => {
    acces
      .charger()
      .then((e) => {
        setEtat(e);
        setNumero(e.telephone_payeur ?? "");
        const actuelle = formuleInitiale || e.formule || "essentiel";
        setFormule(e.tarifs.some((t) => t.formule === actuelle) ? actuelle : (e.tarifs[0]?.formule ?? "essentiel"));
      })
      .catch(() => setEtat(null)); // hors ligne ou pas le droit : le bloc ne s'affiche pas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Suivi du paiement ouvert : l'état est redemandé au serveur, qui interroge le prestataire.
  useEffect(() => {
    if (!enCours) return;
    const minuteur = setInterval(() => void verifier(enCours.reference, false), INTERVALLE_SUIVI_MS);
    return () => clearInterval(minuteur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enCours?.reference]);

  if (!etat?.disponible) return null;
  const devise = etat.devise;

  const optionsPayables = Object.entries(etat.options ?? {}).filter(
    ([cle, o]) => o.source !== "pro" && o.source !== "exception" && etat.tarifs_options.some((t) => t.option === cle),
  );
  const lignes = option
    ? etat.tarifs_options.filter((t) => t.option === option)
    : etat.tarifs.filter((t) => t.formule === formule);
  const tarif = lignes.find((t) => t.duree_mois === duree);
  const meilleureRemise = Math.max(0, ...lignes.map((t) => Number(t.remise)));
  const finActuelle = option ? (etat.options[option]?.fin ?? null) : finAbonnement;
  const finApres = nouvelleFin(finActuelle, duree);
  const libelleChoix = option ? `${etat.options[option]?.libelle ?? option} (option)` : (FORMULES[formule]?.nom ?? formule);

  const chiffresNumero = numero.replace(/\D/g, "").length;
  const numeroValide = moyen === "carte" || (chiffresNumero >= 8 && chiffresNumero <= 15);

  async function payer() {
    if (!numeroValide) {
      setErreur("Indiquez le numéro Mobile Money qui va payer (8 chiffres au moins).");
      return;
    }
    setErreur(null);
    setResultat(null);
    setEnvoi(true);
    try {
      const commun = { dureeMois: duree, moyen, numero: moyen === "mobile_money" ? numero.trim() : "" };
      const paiement = await acces.ouvrir(option ? { option, ...commun } : { formule, ...commun });
      debutSuivi.current = Date.now();
      setFinAnnoncee(finApres);
      setEnCours(paiement);
      acces.ouvrirLien(paiement.url_paiement);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Le paiement n'a pas pu être ouvert.");
    } finally {
      setEnvoi(false);
    }
  }

  async function verifier(reference: string, manuel: boolean) {
    try {
      const paiement = await acces.statut(reference);
      if (paiement.statut === "en_attente") {
        if (Date.now() - debutSuivi.current > DUREE_SUIVI_MS) {
          setEnCours(null);
          setErreur("Paiement toujours en attente. S'il a été fait, l'abonnement sera prolongé dès sa confirmation.");
        } else if (manuel) {
          setErreur("Pas encore confirmé. Terminez le paiement dans la page qui s'est ouverte.");
        }
        return;
      }
      setEnCours(null);
      setErreur(null);
      setResultat(paiement);
      if (paiement.statut === "reussi") onReussi();
    } catch {
      if (manuel) setErreur("Vérification impossible pour l'instant : vérifiez votre connexion.");
    }
  }

  const bandeauTest = etat.simulation && (
    <p className="message-avertissement-auth">Mode test : paiement simulé, aucun argent réel.</p>
  );

  // --- Paiement réussi : reçu ---
  if (resultat?.statut === "reussi") {
    return (
      <section className="paiement-en-ligne">
        {bandeauTest}
        <div className="recu-paiement-en-ligne">
          <span className="icone-recu-paiement" aria-hidden="true">
            <Icone nom="marche" />
          </span>
          <h4>Paiement reçu, merci !</h4>
          {finAnnoncee && (
            <p className="fin-recu-paiement">
              {resultat.option ? "Option prolongée" : "Abonnement prolongé"} jusqu'au <strong>{dateCourte(finAnnoncee)}</strong>
            </p>
          )}
          <dl className="details-recu-paiement">
            <div>
              <dt>Montant</dt>
              <dd>{prix(resultat.montant, resultat.devise)}</dd>
            </div>
            <div>
              <dt>Durée</dt>
              <dd>{resultat.duree_mois} mois</dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{dateCourte(resultat.date_confirmation ?? resultat.date)}</dd>
            </div>
            <div>
              <dt>Référence</dt>
              <dd>
                <code>{resultat.reference}</code>
              </dd>
            </div>
          </dl>
          <button
            type="button"
            className="lien"
            onClick={() => {
              setResultat(null);
              setOuvert(true);
            }}
          >
            Faire un autre paiement
          </button>
        </div>
      </section>
    );
  }

  // --- Paiement ouvert : suivi en 3 étapes ---
  if (enCours) {
    return (
      <section className="paiement-en-ligne">
        {bandeauTest}
        <ol className="etapes-suivi-paiement">
          <li className="fait">
            <span className="pastille-etape">✓</span> Page de paiement ouverte
          </li>
          <li className="actif">
            <span className="pastille-etape roue-attente" aria-hidden="true" /> Paiement de{" "}
            <strong>{prix(enCours.montant, enCours.devise)}</strong> en cours
          </li>
          <li>
            <span className="pastille-etape">3</span> Confirmation
          </li>
        </ol>
        <p className="note-aide">
          Terminez le paiement dans la page qui s'est ouverte. Cette fenêtre se met à jour toute seule dès la
          confirmation.
        </p>
        {erreur && <div className="message-erreur">{erreur}</div>}
        <div className="actions-formulaire">
          <button type="button" className="bouton-primaire" onClick={() => void verifier(enCours.reference, true)}>
            J'ai fini : vérifier
          </button>
          <button type="button" className="lien" onClick={() => acces.ouvrirLien(enCours.url_paiement)}>
            Rouvrir la page de paiement
          </button>
        </div>
      </section>
    );
  }

  // --- Replié (ancien usage hors carte) ---
  if (!ouvert) {
    return (
      <section className="paiement-en-ligne">
        <p className="note-aide">Mobile Money ou carte bancaire : l'abonnement est prolongé dès que le paiement est confirmé.</p>
        <button type="button" className="bouton-primaire" onClick={() => setOuvert(true)}>
          <Icone nom="carte" /> Payer en ligne
        </button>
      </section>
    );
  }

  // --- Choix : formule, durée, récapitulatif ---
  return (
    <section className="paiement-en-ligne">
      {bandeauTest}
      {resultat?.statut === "echoue" && (
        <div className="message-erreur">Paiement non abouti : aucun montant n'a été validé. Vous pouvez réessayer.</div>
      )}
      {erreur && <div className="message-erreur">{erreur}</div>}

      <h4 className="titre-etape-paiement">
        <span className="numero-etape-paiement">1</span> {option ? "Choisissez l'option" : "Choisissez votre formule"}
      </h4>
      {!option ? (
        <div className="cartes-formules-paiement">
          {["essentiel", "pro"]
            .filter((f) => etat.tarifs.some((t) => t.formule === f))
            .map((f) => {
              const mensuel = etat.tarifs.find((t) => t.formule === f && t.duree_mois === 1);
              return (
                <button
                  key={f}
                  type="button"
                  className={`carte-formule-paiement${formule === f ? " choisie" : ""}`}
                  onClick={() => setFormule(f)}
                  aria-pressed={formule === f}
                >
                  <span className="entete-carte-formule">
                    <strong>{FORMULES[f]?.nom ?? f}</strong>
                    {etat.formule === f && <span className="badge-formule-actuelle">Votre formule</span>}
                  </span>
                  {mensuel && (
                    <span className="prix-carte-formule">
                      {prix(mensuel.prix, devise)} <small>/ mois</small>
                    </span>
                  )}
                  <ul>
                    {(FORMULES[f]?.points ?? []).map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </button>
              );
            })}
        </div>
      ) : (
        <div className="cartes-formules-paiement">
          {optionsPayables.map(([cle, o]) => {
            const mensuel = etat.tarifs_options.find((t) => t.option === cle && t.duree_mois === 1);
            return (
              <button
                key={cle}
                type="button"
                className={`carte-formule-paiement${option === cle ? " choisie" : ""}`}
                onClick={() => setOption(cle)}
                aria-pressed={option === cle}
              >
                <span className="entete-carte-formule">
                  <strong>{o.libelle}</strong>
                  {o.droit && <span className="badge-formule-actuelle">Jusqu'au {dateCourte(o.fin)}</span>}
                </span>
                {mensuel && (
                  <span className="prix-carte-formule">
                    {prix(mensuel.prix, devise)} <small>/ mois</small>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {optionsPayables.length > 0 && (
        <button
          type="button"
          className="lien lien-option-seule"
          onClick={() => {
            setOption(option ? "" : optionsPayables[0][0]);
            setDuree(1);
          }}
        >
          {option ? "← Revenir aux formules" : "Payer seulement une option (formule Essentiel)"}
        </button>
      )}

      <h4 className="titre-etape-paiement">
        <span className="numero-etape-paiement">2</span> Choisissez la durée
      </h4>
      <div className="durees-paiement">
        {DUREES.map((mois) => {
          const t = lignes.find((x) => x.duree_mois === mois);
          if (!t) return null;
          const remise = Number(t.remise);
          return (
            <button
              key={mois}
              type="button"
              className={`pastille-duree-paiement${duree === mois ? " choisie" : ""}`}
              onClick={() => setDuree(mois)}
              aria-pressed={duree === mois}
            >
              {remise > 0 && remise === meilleureRemise && <span className="badge-economique">Le plus économique</span>}
              <strong>{mois === 1 ? "1 mois" : `${mois} mois`}</strong>
              <span className="total-duree">{prix(t.prix, devise)}</span>
              <small>
                {remise > 0 ? `−${remise} % · ` : ""}
                {prix(Number(t.prix) / mois, devise)}/mois
              </small>
            </button>
          );
        })}
      </div>

      <h4 className="titre-etape-paiement">
        <span className="numero-etape-paiement">3</span> Récapitulatif
      </h4>
      <div className="recapitulatif-paiement">
        <div className="lignes-recapitulatif">
          <div>
            <span>{libelleChoix}</span>
            <span>{duree === 1 ? "1 mois" : `${duree} mois`}</span>
          </div>
          <div>
            <span>{option ? "Votre option ira jusqu'au" : "Votre abonnement ira jusqu'au"}</span>
            <strong>{dateCourte(finApres)}</strong>
          </div>
          <div className="total-recapitulatif">
            <span>Total</span>
            <strong>{tarif ? prix(tarif.prix, devise) : "—"}</strong>
          </div>
        </div>
        <div className="colonne-payer-recapitulatif">
          <div className="choix-moyen-paiement" role="radiogroup" aria-label="Payer avec">
            <button
              type="button"
              role="radio"
              aria-checked={moyen === "mobile_money"}
              className={`option-moyen-paiement${moyen === "mobile_money" ? " choisie" : ""}`}
              onClick={() => setMoyen("mobile_money")}
            >
              <Icone nom="telephone" /> Mobile Money
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={moyen === "carte"}
              className={`option-moyen-paiement${moyen === "carte" ? " choisie" : ""}`}
              onClick={() => setMoyen("carte")}
            >
              <Icone nom="carte" /> Carte bancaire
            </button>
          </div>
          <div className="champ-numero-payeur">
            {moyen === "mobile_money" && <label htmlFor="numero-payeur">Numéro Mobile Money qui paie</label>}
            <div className="ligne-numero-payer">
              {moyen === "mobile_money" && (
                <input
                  id="numero-payeur"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="Ex. 07 00 00 00 00"
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  aria-invalid={numero.trim() !== "" && !numeroValide}
                />
              )}
              <button
                type="button"
                className="bouton-primaire bouton-payer-en-ligne"
                onClick={payer}
                disabled={envoi || !tarif || !numeroValide}
              >
                {envoi ? "Ouverture…" : tarif ? `Payer ${prix(tarif.prix, devise)}` : "Pas de tarif pour ce choix"}
              </button>
            </div>
            {moyen === "mobile_money" ? (
              <small>
                Modifiable si vous payez avec un autre numéro. Vous choisirez l'opérateur sur la page de paiement (
                {OPERATEURS.join(", ")}, selon votre pays), puis validerez sur votre téléphone.
              </small>
            ) : (
              <small>Le numéro de carte se saisit sur la page sécurisée du prestataire, jamais dans Nafa Boutik.</small>
            )}
          </div>
          <p className="note-aide note-securite-paiement">
            Paiement sécurisé. Le montant est vérifié par notre serveur ; l'abonnement est prolongé dès la confirmation.
          </p>
        </div>
      </div>
    </section>
  );
}
