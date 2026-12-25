import { useEffect, useState } from "react";

import { api } from "../api/client";
import type {
  AbonnementDetail,
  BoutiqueDetail,
  DeclarationPaiementAbonnement,
  EtatAbonnement,
  Session,
} from "../api/client";
import { formaterMontant } from "../lib/formatage";
import { texteEssai } from "./BandeauAbonnement";
import BlocPaiementEnLigne, { FORMULES, type AccesPaiementEnLigne } from "./BlocPaiementEnLigne";
import Icone from "./Icone";

/** Accès aux données (seule partie qui diffère entre le bureau et le web). */
const donnees = {
  boutique: (session: Session): Promise<BoutiqueDetail | undefined> => api.reglages.obtenirBoutique(session.boutiqueId),
  etat: (session: Session): Promise<EtatAbonnement> => api.abonnement.etat(session.boutiqueId),
  detail: async (session: Session): Promise<AbonnementDetail> => {
    const resultat = await api.comptes.abonnementBoutique(session);
    if (!resultat.succes) throw new Error(resultat.message);
    return resultat.resultat;
  },
  declarer: async (session: Session, declaration: DeclarationPaiementAbonnement): Promise<void> => {
    const resultat = await api.comptes.declarerPaiementAbonnement(session, declaration);
    if (!resultat.succes) throw new Error(resultat.message);
  },
  ouvrirLien: (url: string) => api.systeme.ouvrirExterne(url),
  /** Paiement en ligne (paiements/views.py) et relecture de l'abonnement après paiement. */
  paiementEnLigne: (session: Session): AccesPaiementEnLigne => ({
    charger: async () => {
      const r = await api.comptes.etatPaiementEnLigne(session);
      if (!r.succes) throw new Error(r.message);
      return r.resultat;
    },
    ouvrir: async (choix) => {
      const r = await api.comptes.ouvrirPaiementEnLigne(session, choix);
      if (!r.succes) throw new Error(r.message);
      return r.resultat;
    },
    statut: async (reference) => {
      const r = await api.comptes.statutPaiementEnLigne(session, reference);
      if (!r.succes) throw new Error(r.message);
      return r.resultat;
    },
    ouvrirLien: (url) => void api.systeme.ouvrirExterne(url),
  }),
  relireAbonnement: async (session: Session): Promise<void> => {
    await api.auth.rafraichirPermissions(session).catch(() => null);
  },
  /** Code d'activation (bureau seulement : il sert quand il n'y a pas internet). */
  activerParCode: async (session: Session, code: string): Promise<EtatAbonnement> => {
    const resultat = await api.abonnement.activerParCode(session.boutiqueId, code);
    if (!resultat.succes) throw new Error(resultat.message);
    return resultat.resultat.etat;
  },
  /** Aperçu d'un code : signature vérifiée et contenu lu, rien n'est enregistré. */
  lireCode: async (code: string): Promise<CodeLu> => {
    const resultat = await api.abonnement.lireCode(code);
    if (!resultat.succes) throw new Error(resultat.message);
    return resultat.resultat;
  },
};

// --- Fenêtre « Abonnement » : où en est l'abonnement, comment le renouveler, historique ---
// Ouverte depuis le bandeau de fin d'abonnement, les notifications « Abonnement »
// et la carte « ⭐ Abonnement » des Informations boutique.

const LIBELLES_FORMULE: Record<string, string> = { essentiel: "Essentiel", pro: "Pro" };
const LIBELLES_OPTIONS: Record<string, string> = { en_ligne: "En ligne", reseau: "Réseau", mobile: "Mobile" };
const DESCRIPTIONS_OPTIONS: Record<string, string> = {
  en_ligne: "Sauvegarde en ligne et accès à la boutique depuis n'importe où",
  reseau: "Plusieurs caisses reliées au poste principal, sans internet",
  mobile: "L'application sur téléphone Android",
};

/** Icônes des cartes d'action (traits simples, couleur du texte). */
const trait = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ICONES = {
  carte: (
    <svg viewBox="0 0 24 24" width="22" height="22" {...trait}>
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <path d="M2.5 10h19M6.5 15h4" />
    </svg>
  ),
  telephone: (
    <svg viewBox="0 0 24 24" width="22" height="22" {...trait}>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2" />
      <path d="M10.5 18.5h3" />
    </svg>
  ),
  cle: (
    <svg viewBox="0 0 24 24" width="22" height="22" {...trait}>
      <circle cx="8" cy="12" r="4" />
      <path d="M12 12h9.5M18 12v3.5M21 12v2.5" />
    </svg>
  ),
  message: (
    <svg viewBox="0 0 24 24" width="22" height="22" {...trait}>
      <path d="M4 5h16v11H9l-5 4z" />
    </svg>
  ),
  tarif: (
    <svg viewBox="0 0 24 24" width="22" height="22" {...trait}>
      <path d="M3 12.5V4h8.5L21 13.5 13.5 21z" />
      <circle cx="7.5" cy="8.5" r="1.3" />
    </svg>
  ),
  liste: (
    <svg viewBox="0 0 24 24" width="22" height="22" {...trait}>
      <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
    </svg>
  ),
};

/** Contenu lu d'un code d'activation (aperçu avant de l'activer). */
interface CodeLu {
  boutiqueId: string;
  dateFin: string;
  formule: string;
  options: string[];
}

const OPERATEURS = [
  { valeur: "wave", libelle: "Wave" },
  { valeur: "orange_money", libelle: "Orange Money" },
  { valeur: "mtn", libelle: "MTN Mobile Money" },
  { valeur: "moov", libelle: "Moov Money" },
];

const CLASSES_STATUT: Record<string, string> = {
  en_attente: "badge-brouillon",
  validee: "badge-recue",
  rejetee: "badge-annulee",
};

type VueAbonnement = null | "en_ligne" | "mobile_money" | "code" | "tarifs" | "historique";

const TITRES_VUES: Record<Exclude<VueAbonnement, null>, string> = {
  en_ligne: "Payer en ligne",
  mobile_money: "Mobile Money",
  code: "Code d'activation",
  tarifs: "Tarifs",
  historique: "Historique",
};

interface DeclarationSaisie {
  formule: string;
  /** Vide : l'abonnement ; sinon une option payante. */
  option: string;
  dureeMois: string;
  montant: string;
  mode: string;
  reference: string;
  /** Numéro qui a envoyé l'argent : pré-rempli avec le téléphone du compte, modifiable. */
  numeroPayeur: string;
}

function date(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("fr-FR") : "";
}

function texteEtat(etat: EtatAbonnement | null): { texte: string; classe?: string } {
  if (etat?.essai && (etat.niveau === "ok" || etat.niveau === "bientot")) return { texte: texteEssai(etat.essai) };
  if (!etat || !etat.dateExpiration) return { texte: "Sans limite" };
  const jours = etat.joursRestants ?? 0;
  if (etat.niveau === "ok") return { texte: `Actif, jusqu'au ${date(etat.dateExpiration)}` };
  if (etat.niveau === "bientot") {
    const quand = jours <= 0 ? "aujourd'hui" : jours === 1 ? "demain" : `dans ${jours} jours`;
    return { texte: `Se termine le ${date(etat.dateExpiration)} (${quand})`, classe: "texte-avertissement" };
  }
  if (etat.niveau === "grace") {
    return { texte: `Expiré le ${date(etat.dateExpiration)} — vente possible jusqu'au ${date(etat.finGrace)}`, classe: "texte-erreur" };
  }
  return { texte: `Expiré : vente bloquée depuis le ${date(etat.finGrace)}`, classe: "texte-erreur" };
}

/** Prix d'abonnement : en FCFA comme le reste de l'appli, ou dans la devise du pays (XAF, GNF…). */
function prixEnDevise(valeur: string | number, devise: string | undefined): string {
  if (!devise || devise === "XOF") return formaterMontant(Number(valeur));
  return `${Number(valeur).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${devise}`;
}

export default function ModaleAbonnement({ session, onFermer }: { session: Session; onFermer: () => void }) {
  const [boutique, setBoutique] = useState<BoutiqueDetail | null>(null);
  const [etat, setEtat] = useState<EtatAbonnement | null>(null);
  const [detail, setDetail] = useState<AbonnementDetail | null>(null);
  const prixAbonnement = (valeur: string | number) => prixEnDevise(valeur, detail?.devise_abonnement);
  const [erreurDetail, setErreurDetail] = useState<string | null>(null);
  const responsable = !!session.permissions.gerer_utilisateurs_reglages;
  // Payer l'abonnement : le Patron ou un rôle qui gère la trésorerie (décision du 2026-12-15).
  const peutPayer = responsable || !!session.permissions.gerer_tresorerie;
  const [declaration, setDeclaration] = useState<DeclarationSaisie | null>(null);
  // Accueil = résumé + cartes ; chaque carte ouvre sa vue (« ← Retour » revient aux cartes).
  const [vue, setVue] = useState<VueAbonnement>(null);
  const [enLigneDisponible, setEnLigneDisponible] = useState(false);
  const [erreurDeclaration, setErreurDeclaration] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [codeActivation, setCodeActivation] = useState("");
  const [erreurActivation, setErreurActivation] = useState<string | null>(null);
  const [messageActivation, setMessageActivation] = useState<string | null>(null);
  const [activationEnCours, setActivationEnCours] = useState(false);
  // Numéro de paiement copié (retour « ✓ Copié ») et formule choisie depuis « Tarifs ».
  const [copie, setCopie] = useState<string | null>(null);
  const [formuleAPayer, setFormuleAPayer] = useState("");

  function copier(texte: string) {
    void navigator.clipboard
      ?.writeText(texte)
      .then(() => {
        setCopie(texte);
        setTimeout(() => setCopie(null), 2000);
      })
      .catch(() => {});
  }

  // Aperçu du code pendant la saisie (signature vérifiée sur l'appareil, rien n'est enregistré).
  const [apercuCode, setApercuCode] = useState<{
    lu?: CodeLu;
    erreur?: string;
    autreBoutique?: boolean;
    sansEffet?: boolean;
  } | null>(null);
  useEffect(() => {
    const code = codeActivation.trim();
    if (!code) {
      setApercuCode(null);
      return;
    }
    let actif = true;
    donnees
      .lireCode(code)
      .then((lu) => {
        if (!actif) return;
        const finActuelle = etat?.dateExpiration?.slice(0, 10) ?? "";
        setApercuCode({
          lu,
          autreBoutique: lu.boutiqueId !== session.boutiqueId,
          sansEffet:
            !!finActuelle &&
            lu.dateFin <= finActuelle &&
            lu.formule === (boutique?.formule || "essentiel") &&
            lu.options.length === 0,
        });
      })
      .catch((e) => {
        if (actif) setApercuCode({ erreur: e instanceof Error ? e.message : "Code d'activation invalide." });
      });
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeActivation, etat?.dateExpiration]);

  async function coller() {
    try {
      const texte = await navigator.clipboard.readText();
      if (texte) setCodeActivation(texte.trim());
    } catch {
      setErreurActivation("Collage impossible ici : collez le code dans le champ (clic droit → Coller).");
    }
  }

  async function activerParCode() {
    setErreurActivation(null);
    setMessageActivation(null);
    setActivationEnCours(true);
    try {
      const nouvelEtat = await donnees.activerParCode(session, codeActivation);
      setEtat(nouvelEtat);
      setCodeActivation("");
      setMessageActivation(nouvelEtat.dateExpiration ? date(nouvelEtat.dateExpiration) : "sans limite");
    } catch (e) {
      setErreurActivation(e instanceof Error ? e.message : "Code d'activation refusé.");
    } finally {
      setActivationEnCours(false);
    }
  }

  function chargerDetail() {
    donnees
      .detail(session)
      .then(setDetail)
      .catch(() => setErreurDetail("Historique et coordonnées de paiement disponibles en ligne uniquement : vérifiez votre connexion."));
  }

  useEffect(() => {
    if (!peutPayer) return;
    donnees
      .paiementEnLigne(session)
      .charger()
      .then((e) => setEnLigneDisponible(e.disponible))
      .catch(() => setEnLigneDisponible(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, peutPayer]);

  useEffect(() => {
    donnees.boutique(session).then((b) => setBoutique(b ?? null));
    donnees.etat(session).then(setEtat).catch(() => {});
    if (responsable) chargerDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, responsable]);

  function ouvrirVue(suivante: Exclude<VueAbonnement, null>) {
    setMessage(null);
    setErreurDeclaration(null);
    if (suivante === "code") {
      setErreurActivation(null);
      setMessageActivation(null);
    }
    if (suivante === "mobile_money") {
      const formuleBoutique = boutique?.formule || "essentiel";
      setDeclaration({
        formule: formuleBoutique,
        option: "",
        dureeMois: "1",
        montant: prixTarif(formuleBoutique, "1"),
        mode: "",
        reference: "",
        numeroPayeur: detail?.telephone_payeur ?? "",
      });
    }
    setVue(suivante);
  }

  function ouvrirWhatsApp() {
    if (!detail?.renouvellement.whatsapp) return;
    donnees.ouvrirLien(
      `https://wa.me/${detail.renouvellement.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(messageWhatsApp)}`,
    );
  }

  function prixTarif(formule: string, dureeMois: string, option = ""): string {
    const tarif = option
      ? detail?.tarifs_options?.find((t) => t.option === option && String(t.duree_mois) === dureeMois)
      : detail?.tarifs.find((t) => t.formule === formule && String(t.duree_mois) === dureeMois);
    return tarif ? String(Number(tarif.prix)) : "";
  }

  function changerDeclaration(champs: Partial<DeclarationSaisie>) {
    if (!declaration) return;
    const suivante = { ...declaration, ...champs };
    if ("formule" in champs || "dureeMois" in champs || "option" in champs) {
      const prix = prixTarif(suivante.formule, suivante.dureeMois, suivante.option);
      if (prix) suivante.montant = prix;
    }
    setDeclaration(suivante);
  }

  async function declarer() {
    if (!declaration) return;
    setErreurDeclaration(null);
    if (!(Number(declaration.montant) > 0)) return setErreurDeclaration("Indiquez le montant envoyé.");
    if (!declaration.mode) return setErreurDeclaration("Indiquez par quel opérateur vous avez payé.");
    const chiffresNumero = declaration.numeroPayeur.replace(/\D/g, "").length;
    if (chiffresNumero < 8 || chiffresNumero > 15) {
      return setErreurDeclaration("Indiquez le numéro qui a envoyé l'argent (8 chiffres au moins).");
    }
    if (!declaration.reference.trim()) {
      return setErreurDeclaration("Indiquez la référence de la transaction (reçue par SMS).");
    }
    setEnvoi(true);
    try {
      await donnees.declarer(session, {
        formule: declaration.formule,
        ...(declaration.option ? { option: declaration.option } : {}),
        dureeMois: Number(declaration.dureeMois),
        montant: Number(declaration.montant),
        mode: declaration.mode,
        reference: declaration.reference.trim(),
        numeroPayeur: declaration.numeroPayeur.trim(),
      });
      setDeclaration(null);
      setVue(null);
      setMessage("Paiement déclaré. Votre abonnement sera prolongé dès sa vérification.");
      chargerDetail();
    } catch (e) {
      setErreurDeclaration(e instanceof Error ? e.message : "Erreur inattendue.");
    } finally {
      setEnvoi(false);
    }
  }

  const formule =
    (LIBELLES_FORMULE[boutique?.formule ?? ""] ?? boutique?.formule ?? "") + (boutique?.essaiFin ? " (essai gratuit)" : "");
  const etatAffiche = texteEtat(etat);
  // Pastille d'état du résumé (même code couleur que les tableaux).
  const resumeEtat: { texte: string; classe: string; detail?: string } = !etat
    ? { texte: "…", classe: "aucune" }
    : etat.essai && (etat.niveau === "ok" || etat.niveau === "bientot")
      ? { texte: "Essai en cours", classe: "essai", detail: etatAffiche.texte }
      : !etat.dateExpiration
        ? { texte: "Actif", classe: "validee" }
        : etat.niveau === "ok"
          ? { texte: "Actif", classe: "validee" }
          : etat.niveau === "bientot"
            ? { texte: "Se termine bientôt", classe: "en_attente" }
            : etat.niveau === "grace"
              ? { texte: "Expiré", classe: "rejetee", detail: `Vente possible jusqu'au ${date(etat.finGrace)}` }
              : { texte: "Expiré", classe: "rejetee", detail: "Vente bloquée" };
  const renouvellement = detail?.renouvellement;
  // « J'ai payé » : options qu'on peut payer seules, et montant attendu pour le choix en cours.
  const optionsPayables = Object.entries(detail?.options ?? {}).filter(
    ([cle, o]) => o.source !== "pro" && o.source !== "exception" && detail?.tarifs_options?.some((t) => t.option === cle),
  );
  const montantAttendu = declaration ? prixTarif(declaration.formule, declaration.dureeMois, declaration.option) : "";
  // Historique : première période et total des paiements.
  const clientDepuis = detail?.historique.reduce<string | null>(
    (min, p) => (min === null || p.date_debut < min ? p.date_debut : min),
    null,
  );
  const totalPaye = (detail?.historique ?? [])
    .filter((p) => p.nature === "paiement")
    .reduce((total, p) => total + Number(p.montant || 0), 0);
  const messageWhatsApp =
    `Bonjour, je souhaite renouveler l'abonnement de la boutique ${boutique?.nom ?? session.boutiqueNom}` +
    ` (formule ${formule}${etat?.dateExpiration ? `, échéance du ${date(etat.dateExpiration)}` : ""}).`;

  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <div className="modale-entete">
          <h3>Abonnement{vue ? ` › ${TITRES_VUES[vue]}` : ""}</h3>
          <button type="button" className="lien bouton-retour" onClick={() => (vue ? setVue(null) : onFermer())}>
            ← Retour
          </button>
        </div>
        <div className="modale-corps modale-abonnement">
          {vue === null && (
            <>
          <section className="bloc-options-tarif">
            <h5>Votre abonnement</h5>
            <table className="tableau-sobre tableau-sobre-empile tableau-resume-abonnement">
              <thead>
                <tr>
                  <th>Boutique</th>
                  <th>Formule</th>
                  <th>État</th>
                  <th>Fin de l'abonnement</th>
                  <th className="nombre">Jours restants</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td data-label="Boutique">{boutique?.nom ?? session.boutiqueNom}</td>
                  <td data-label="Formule">
                    <strong>{LIBELLES_FORMULE[boutique?.formule ?? ""] ?? boutique?.formule ?? "—"}</strong>
                    {boutique?.essaiFin && <span className="statut-sobre statut-sobre--essai marge-statut">Essai gratuit</span>}
                  </td>
                  <td data-label="État">
                    <span className={`statut-sobre statut-sobre--${resumeEtat.classe}`}>{resumeEtat.texte}</span>
                    {resumeEtat.detail && <div className="sous-info">{resumeEtat.detail}</div>}
                  </td>
                  <td data-label="Fin de l'abonnement">{etat?.dateExpiration ? date(etat.dateExpiration) : "Sans limite"}</td>
                  <td data-label="Jours restants" className="nombre">
                    {etat?.joursRestants == null ? "—" : Math.max(0, etat.joursRestants)}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          {detail?.options && (
            <section className="bloc-options-tarif bloc-options-accueil">
              <h5>Options</h5>
              <table className="tableau-sobre tableau-sobre-empile">
                <thead>
                  <tr>
                    <th>Option</th>
                    <th>Ce qu'elle apporte</th>
                    <th>État</th>
                    <th>Valable jusqu'au</th>
                    <th className="nombre">Prix par mois</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(detail.options).map(([cle, o]) => {
                    const prix = detail.tarifs_options?.find((t) => t.option === cle && t.duree_mois === 1)?.prix;
                    const etatOption =
                      o.source === "pro"
                        ? { texte: "Comprise dans Pro", classe: "validee" }
                        : o.source === "suit"
                          ? { texte: "Active", classe: "validee" }
                          : o.source === "payee"
                            ? { texte: "Active", classe: "validee" }
                            : o.source === "exception"
                              ? { texte: "Offerte", classe: "essai" }
                              : { texte: "Non prise", classe: "aucune" };
                    return (
                      <tr key={cle}>
                        <td data-label="Option">
                          <strong>{LIBELLES_OPTIONS[cle] ?? o.libelle}</strong>
                        </td>
                        <td data-label="Ce qu'elle apporte">{DESCRIPTIONS_OPTIONS[cle] ?? "—"}</td>
                        <td data-label="État">
                          <span className={`statut-sobre statut-sobre--${etatOption.classe}`}>{etatOption.texte}</span>
                        </td>
                        <td data-label="Valable jusqu'au">
                          {o.source === "payee" && o.fin
                            ? date(o.fin)
                            : o.source === "pro" || o.source === "suit"
                              ? "Avec l'abonnement"
                              : o.source === "exception"
                                ? "Sans limite"
                                : "—"}
                        </td>
                        <td data-label="Prix par mois" className="nombre">
                          {o.source === "pro" ? "Inclus" : prix ? prixAbonnement(prix) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {Object.values(detail.options).some((o) => !o.droit) && (
                <p className="note-aide">
                  Pour prendre une option, demandez-la à votre administrateur. Toutes les options sont comprises dans la
                  formule Pro.
                </p>
              )}
            </section>
          )}

          {!responsable && (
            <p className="note-aide">Pour renouveler l'abonnement, prévenez le responsable de la boutique.</p>
          )}
          {erreurDetail && <div className="bloc-hors-ligne">{erreurDetail}</div>}

          {message && <div className="message-succes">{message}</div>}

          {(peutPayer || responsable) && detail && (
            <section className="bloc-options-tarif">
              <h5>Comment renouveler ?</h5>
              <ol className="guide-renouvellement">
                <li>
                  <span className="numero-guide">1</span>
                  <div>
                    <strong>Choisissez</strong>
                    <span>votre formule et la durée (voir Tarifs : plus c'est long, moins c'est cher).</span>
                  </div>
                </li>
                <li>
                  <span className="numero-guide">2</span>
                  <div>
                    <strong>Payez</strong>
                    <span>
                      {enLigneDisponible ? "en ligne (le plus simple) ou par Mobile Money." : "par Mobile Money sur nos numéros."}
                    </span>
                  </div>
                </li>
                <li>
                  <span className="numero-guide">3</span>
                  <div>
                    <strong>C'est prolongé</strong>
                    <span>
                      {enLigneDisponible
                        ? "aussitôt en ligne ; après vérification pour un paiement déclaré."
                        : "après vérification de votre paiement par l'administrateur."}
                    </span>
                  </div>
                </li>
              </ol>
            </section>
          )}

          {(peutPayer || detail) && (
            <section className="bloc-options-tarif">
              <h5>Renouveler</h5>
              <div className="grille-actions-abonnement">
                {peutPayer && enLigneDisponible && (
                  <button
                    type="button"
                    className="carte-action-abonnement carte-action-abonnement--principale"
                    onClick={() => {
                      setFormuleAPayer("");
                      ouvrirVue("en_ligne");
                    }}
                  >
                    <span className="icone-action-abonnement" aria-hidden="true">{ICONES.carte}</span>
                    <span className="texte-action-abonnement">
                      <span className="titre-action-abonnement">
                        Payer en ligne <span className="etiquette-action">Recommandé</span>
                      </span>
                      <span>Mobile Money ou carte bancaire. L'abonnement est prolongé dès la confirmation.</span>
                    </span>
                    <span className="fleche-action-abonnement" aria-hidden="true">→</span>
                  </button>
                )}
                {detail && (
                  <button type="button" className="carte-action-abonnement" onClick={() => ouvrirVue("mobile_money")}>
                    <span className="icone-action-abonnement" aria-hidden="true">{ICONES.telephone}</span>
                    <span className="texte-action-abonnement">
                      <span className="titre-action-abonnement">Déclarer un paiement Mobile Money</span>
                      <span>Vous avez envoyé l'argent sur nos numéros : indiquez la référence reçue par SMS.</span>
                    </span>
                    <span className="fleche-action-abonnement" aria-hidden="true">→</span>
                  </button>
                )}
                {responsable && (
                  <button type="button" className="carte-action-abonnement" onClick={() => ouvrirVue("code")}>
                    <span className="icone-action-abonnement" aria-hidden="true">{ICONES.cle}</span>
                    <span className="texte-action-abonnement">
                      <span className="titre-action-abonnement">
                        Code d'activation <span className="etiquette-action etiquette-action--neutre">Sans internet</span>
                      </span>
                      <span>L'administrateur vous a envoyé un code : saisissez-le pour activer l'abonnement.</span>
                    </span>
                    <span className="fleche-action-abonnement" aria-hidden="true">→</span>
                  </button>
                )}
                {renouvellement?.whatsapp && (
                  <button type="button" className="carte-action-abonnement" onClick={ouvrirWhatsApp}>
                    <span className="icone-action-abonnement" aria-hidden="true">{ICONES.message}</span>
                    <span className="texte-action-abonnement">
                      <span className="titre-action-abonnement">Contacter l'administrateur</span>
                      <span>Une question, un problème de paiement : écrivez-nous sur WhatsApp.</span>
                    </span>
                    <span className="fleche-action-abonnement" aria-hidden="true">↗</span>
                  </button>
                )}
              </div>
            </section>
          )}

          {detail && (
            <section className="bloc-options-tarif">
              <h5>Consulter</h5>
              <div className="grille-actions-abonnement">
                {detail.tarifs.length > 0 && (
                  <button type="button" className="carte-action-abonnement" onClick={() => ouvrirVue("tarifs")}>
                    <span className="icone-action-abonnement" aria-hidden="true">{ICONES.tarif}</span>
                    <span className="texte-action-abonnement">
                      <span className="titre-action-abonnement">Tarifs</span>
                      <span>Prix des formules Essentiel et Pro, pour 1, 3, 6 et 12 mois, et des options.</span>
                    </span>
                    <span className="fleche-action-abonnement" aria-hidden="true">→</span>
                  </button>
                )}
                <button type="button" className="carte-action-abonnement" onClick={() => ouvrirVue("historique")}>
                  <span className="icone-action-abonnement" aria-hidden="true">{ICONES.liste}</span>
                  <span className="texte-action-abonnement">
                    <span className="titre-action-abonnement">
                      Historique
                      {detail.demandes.some((d) => d.statut === "en_attente") && (
                        <span className="etiquette-action etiquette-action--attente">Paiement en attente</span>
                      )}
                    </span>
                    <span>
                      {detail.historique.length} période(s) enregistrée(s) et vos paiements déclarés.
                    </span>
                  </span>
                  <span className="fleche-action-abonnement" aria-hidden="true">→</span>
                </button>
              </div>
            </section>
          )}
            </>
          )}
          {vue === "en_ligne" && (
            <>
          {peutPayer && (
            <BlocPaiementEnLigne
              ouvertAuDepart
              finAbonnement={etat?.dateExpiration ?? null}
              formuleInitiale={formuleAPayer || undefined}
              acces={donnees.paiementEnLigne(session)}
              onReussi={() => {
                void donnees.relireAbonnement(session).then(() => {
                  donnees.etat(session).then(setEtat).catch(() => {});
                  donnees.boutique(session).then((b) => setBoutique(b ?? null));
                  if (responsable) chargerDetail();
                });
              }}
            />
          )}
            </>
          )}
          {vue === "mobile_money" && detail && declaration && (
            <section className="paiement-en-ligne">
              {erreurDeclaration && <div className="message-erreur">{erreurDeclaration}</div>}

              <h4 className="titre-etape-paiement">
                <span className="numero-etape-paiement">1</span> Choisissez ce que vous payez
              </h4>
              {optionsPayables.length > 0 && (
                <div className="choix-objet-paiement">
                  <button
                    type="button"
                    className={`option-moyen-paiement${!declaration.option ? " choisie" : ""}`}
                    onClick={() => changerDeclaration({ option: "" })}
                  >
                    L'abonnement
                  </button>
                  {optionsPayables.map(([cle, o]) => (
                    <button
                      key={cle}
                      type="button"
                      className={`option-moyen-paiement${declaration.option === cle ? " choisie" : ""}`}
                      onClick={() => changerDeclaration({ option: cle })}
                    >
                      {o.libelle} (option)
                    </button>
                  ))}
                </div>
              )}
              {!declaration.option && (
                <div className="cartes-formules-paiement cartes-formules-compactes">
                  {["essentiel", "pro"]
                    .filter((f) => detail.tarifs.some((t) => t.formule === f))
                    .map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`carte-formule-paiement${declaration.formule === f ? " choisie" : ""}`}
                        onClick={() => changerDeclaration({ formule: f })}
                        aria-pressed={declaration.formule === f}
                      >
                        <span className="entete-carte-formule">
                          <strong>{LIBELLES_FORMULE[f]}</strong>
                          {boutique?.formule === f && <span className="badge-formule-actuelle">Votre formule</span>}
                        </span>
                        <span className="prix-carte-formule">
                          {prixAbonnement(prixTarif(f, "1") || 0)} <small>/ mois</small>
                        </span>
                      </button>
                    ))}
                </div>
              )}
              <div className="durees-paiement">
                {[1, 3, 6, 12].map((mois) => {
                  const prix = prixTarif(declaration.formule, String(mois), declaration.option);
                  if (!prix) return null;
                  return (
                    <button
                      key={mois}
                      type="button"
                      className={`pastille-duree-paiement${declaration.dureeMois === String(mois) ? " choisie" : ""}`}
                      onClick={() => changerDeclaration({ dureeMois: String(mois) })}
                      aria-pressed={declaration.dureeMois === String(mois)}
                    >
                      <strong>{mois === 1 ? "1 mois" : `${mois} mois`}</strong>
                      <span className="total-duree">{prixAbonnement(prix)}</span>
                    </button>
                  );
                })}
              </div>

              <h4 className="titre-etape-paiement">
                <span className="numero-etape-paiement">2</span> Envoyez l'argent
              </h4>
              <div className="recapitulatif-paiement">
                <div className="lignes-recapitulatif">
                  <div className="total-recapitulatif total-seul">
                    <span>Montant à envoyer</span>
                    <strong>{montantAttendu ? prixAbonnement(montantAttendu) : "—"}</strong>
                  </div>
                  {renouvellement?.instructions && <p className="instructions-abonnement">{renouvellement.instructions}</p>}
                </div>
                <div className="colonne-payer-recapitulatif">
                  {renouvellement && renouvellement.numeros.length > 0 ? (
                    renouvellement.numeros.map((n) => (
                      <div key={n.operateur} className="carte-numero-operateur">
                        <span className="operateur-numero">{n.operateur}</span>
                        <strong className="valeur-numero">{n.numero}</strong>
                        <button type="button" className="bouton-secondaire" onClick={() => copier(n.numero)}>
                          {copie === n.numero ? "✓ Copié" : <><Icone nom="copier" /> Copier</>}
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="note-aide">
                      Aucun numéro de paiement n'est encore indiqué : demandez-le à votre administrateur
                      {renouvellement?.whatsapp ? " sur WhatsApp" : ""}.
                    </p>
                  )}
                </div>
              </div>

              <h4 className="titre-etape-paiement">
                <span className="numero-etape-paiement">3</span> Déclarez votre paiement
              </h4>
              <div className="formulaire-declaration">
                <div className="champ-numero-payeur">
                  <span>Payé par</span>
                  <div className="choix-operateur-declaration">
                    {OPERATEURS.map((o) => (
                      <button
                        key={o.valeur}
                        type="button"
                        className={`option-moyen-paiement${declaration.mode === o.valeur ? " choisie" : ""}`}
                        onClick={() => setDeclaration({ ...declaration, mode: o.valeur })}
                        aria-pressed={declaration.mode === o.valeur}
                      >
                        {o.libelle}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="ligne-champs-declaration">
                  <label className="champ-numero-payeur">
                    <span>Numéro qui a payé</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="Ex. 07 00 00 00 00"
                      value={declaration.numeroPayeur}
                      onChange={(e) => setDeclaration({ ...declaration, numeroPayeur: e.target.value })}
                    />
                  </label>
                  <label className="champ-numero-payeur champ-reference-declaration">
                    <span>Référence reçue par SMS</span>
                    <input
                      value={declaration.reference}
                      onChange={(e) => setDeclaration({ ...declaration, reference: e.target.value })}
                      placeholder="ex. MP241003.1530.A12345"
                    />
                  </label>
                  <label className="champ-numero-payeur">
                    <span>Montant envoyé</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={declaration.montant}
                      onChange={(e) => setDeclaration({ ...declaration, montant: e.target.value })}
                    />
                  </label>
                  <button type="button" className="bouton-primaire bouton-envoyer-declaration" onClick={declarer} disabled={envoi}>
                    {envoi ? "Envoi…" : "Envoyer la déclaration"}
                  </button>
                </div>
                <p className="note-aide">
                  L'administrateur vérifie la référence, puis votre abonnement est prolongé. Vous suivez le statut dans
                  « Historique ».
                </p>
              </div>
            </section>
          )}

          {vue === "code" && responsable && (
            <section className="panneau-activation">
              {messageActivation ? (
                <div className="activation-reussie">
                  <span className="pastille-activation-reussie" aria-hidden="true">
                    ✓
                  </span>
                  <h4>Abonnement activé</h4>
                  <p>
                    Votre abonnement est valable jusqu'au <strong>{messageActivation}</strong>.
                  </p>
                  <button type="button" className="bouton-primaire" onClick={() => setVue(null)}>
                    Terminer
                  </button>
                </div>
              ) : (
                <>
                  <header className="entete-activation">
                    <h4>Activer avec un code</h4>
                    <p>
                      Saisissez le code reçu de l'administrateur après votre paiement. Il est vérifié sur cet appareil,
                      sans connexion internet.
                    </p>
                  </header>

                  <dl className="statut-activation">
                    <div>
                      <dt>Formule actuelle</dt>
                      <dd>{formule || "—"}</dd>
                    </div>
                    <div>
                      <dt>État</dt>
                      <dd className={etatAffiche.classe ?? ""}>{etatAffiche.texte}</dd>
                    </div>
                  </dl>

                  <div className="champ-activation">
                    <label htmlFor="code-activation">Code d'activation</label>
                    <div className="ligne-champ-activation">
                      <input
                        id="code-activation"
                        className="saisie-code-activation"
                        placeholder="GS-XXXXX-XXXXX-XXXXX-…"
                        value={codeActivation}
                        onChange={(e) => setCodeActivation(e.target.value)}
                        spellCheck={false}
                        autoComplete="off"
                        aria-invalid={!!apercuCode?.erreur || !!apercuCode?.autreBoutique}
                      />
                      {codeActivation ? (
                        <button
                          type="button"
                          className="bouton-secondaire"
                          onClick={() => {
                            setCodeActivation("");
                            setErreurActivation(null);
                          }}
                        >
                          Effacer
                        </button>
                      ) : (
                        <button type="button" className="bouton-secondaire" onClick={coller}>
                          Coller
                        </button>
                      )}
                    </div>
                    {apercuCode?.lu && !apercuCode.autreBoutique && (
                      <p className={`retour-activation ${apercuCode.sansEffet ? "retour-activation--alerte" : "retour-activation--ok"}`}>
                        {apercuCode.sansEffet
                          ? `Code valide, mais votre abonnement court déjà jusqu'au ${date(apercuCode.lu.dateFin)} : il ne le prolongera pas.`
                          : `Code valide : formule ${LIBELLES_FORMULE[apercuCode.lu.formule] ?? apercuCode.lu.formule} jusqu'au ${date(apercuCode.lu.dateFin)}${
                              apercuCode.lu.options.length > 0
                                ? `, options ${apercuCode.lu.options.map((o) => LIBELLES_OPTIONS[o] ?? o).join(", ")}`
                                : ""
                            }.`}
                      </p>
                    )}
                    {apercuCode?.autreBoutique && (
                      <p className="retour-activation retour-activation--erreur">Ce code est destiné à une autre boutique.</p>
                    )}
                    {apercuCode?.erreur && <p className="retour-activation retour-activation--erreur">{apercuCode.erreur}</p>}
                    {erreurActivation && <p className="retour-activation retour-activation--erreur">{erreurActivation}</p>}
                  </div>

                  <footer className="pied-activation">
                    {renouvellement?.whatsapp ? (
                      <button type="button" className="lien" onClick={ouvrirWhatsApp}>
                        Pas encore de code ? Le demander sur WhatsApp
                      </button>
                    ) : (
                      <span className="note-aide">Pas encore de code ? Contactez votre administrateur.</span>
                    )}
                    <button
                      type="button"
                      className="bouton-primaire"
                      disabled={!apercuCode?.lu || apercuCode.autreBoutique || activationEnCours}
                      onClick={activerParCode}
                    >
                      {activationEnCours ? "Vérification…" : "Activer l'abonnement"}
                    </button>
                  </footer>
                </>
              )}
            </section>
          )}

          {vue === "tarifs" && detail && (
            <section className="panneau-activation panneau-large">
              <header className="entete-activation">
                <h4>Tarifs de l'abonnement</h4>
                <p>
                  Prix par mois, et remises pour un paiement de 3, 6 ou 12 mois. Montants en{" "}
                  {detail.devise_abonnement && detail.devise_abonnement !== "XOF" ? detail.devise_abonnement : "FCFA"}.
                </p>
              </header>

              <div className="grille-tarifs">
                {["essentiel", "pro"]
                  .filter((f) => detail.tarifs.some((t) => t.formule === f))
                  .map((f) => {
                    const actuelle = boutique?.formule === f;
                    return (
                      <article key={f} className={`offre-tarif${actuelle ? " offre-tarif--actuelle" : ""}`}>
                        <div className="entete-offre">
                          <h5>{LIBELLES_FORMULE[f]}</h5>
                          {actuelle && <span className="etiquette-offre">Votre formule</span>}
                        </div>
                        <p className="prix-offre">
                          {prixAbonnement(prixTarif(f, "1") || 0)}
                          <span> / mois</span>
                        </p>
                        <ul className="contenu-offre">
                          {(FORMULES[f]?.points ?? []).map((point) => (
                            <li key={point}>{point}</li>
                          ))}
                        </ul>
                        <table className="durees-offre">
                          <thead>
                            <tr>
                              <th>Durée</th>
                              <th>Remise</th>
                              <th className="nombre">Prix</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[1, 3, 6, 12].map((mois) => {
                              const t = detail.tarifs.find((x) => x.formule === f && x.duree_mois === mois);
                              if (!t) return null;
                              return (
                                <tr key={mois}>
                                  <th scope="row">{mois === 1 ? "1 mois" : `${mois} mois`}</th>
                                  <td>{Number(t.remise) > 0 ? <span className="remise-offre">−{Number(t.remise)} %</span> : "—"}</td>
                                  <td className="nombre">{prixAbonnement(t.prix)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {peutPayer && enLigneDisponible && (
                          <button
                            type="button"
                            className={actuelle ? "bouton-primaire" : "bouton-secondaire"}
                            onClick={() => {
                              setFormuleAPayer(f);
                              ouvrirVue("en_ligne");
                            }}
                          >
                            {actuelle ? "Renouveler" : `Passer à ${LIBELLES_FORMULE[f]}`}
                          </button>
                        )}
                      </article>
                    );
                  })}
              </div>

              {(detail.tarifs_options?.length ?? 0) > 0 && (
                <div className="bloc-options-tarif">
                  <h5>Options de la formule Essentiel</h5>
                  <table className="tableau-sobre">
                    <thead>
                      <tr>
                        <th>Option</th>
                        <th>Prix par mois</th>
                        <th>Chez vous</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(detail.options ?? {}).map(([cle, o]) => {
                        const mensuel = detail.tarifs_options?.find((t) => t.option === cle && t.duree_mois === 1);
                        if (!mensuel) return null;
                        return (
                          <tr key={cle}>
                            <td>{LIBELLES_OPTIONS[cle] ?? o.libelle}</td>
                            <td className="nombre">{prixAbonnement(mensuel.prix)}</td>
                            <td>{o.droit ? "Active" : "Non prise · comprise dans Pro"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {vue === "historique" && detail && (
            <section className="panneau-activation panneau-large">
              <header className="entete-activation">
                <h4>Historique de l'abonnement</h4>
                <p>Périodes enregistrées et paiements que vous avez déclarés.</p>
              </header>

              <dl className="statut-activation statut-trois">
                <div>
                  <dt>Client depuis</dt>
                  <dd>{clientDepuis ? date(clientDepuis) : "—"}</dd>
                </div>
                <div>
                  <dt>Total payé</dt>
                  <dd>{prixAbonnement(totalPaye)}</dd>
                </div>
                <div>
                  <dt>Périodes</dt>
                  <dd>{detail.historique.length}</dd>
                </div>
              </dl>

              {detail.demandes.length > 0 && (
                <div className="bloc-options-tarif">
                  <h5>Paiements déclarés</h5>
                  <table className="tableau-sobre tableau-sobre-empile">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Objet</th>
                        <th>Moyen</th>
                        <th>Référence</th>
                        <th className="nombre">Montant</th>
                        <th>Statut</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.demandes.map((d, i) => (
                        <tr key={i}>
                          <td data-label="Date">{date(d.date)}</td>
                          <td data-label="Objet">
                            {d.option_libelle || LIBELLES_FORMULE[d.formule] || d.formule}, {d.duree_libelle}
                          </td>
                          <td data-label="Moyen">
                            {d.mode_libelle}
                            {d.numero_payeur && <div className="sous-info">{d.numero_payeur}</div>}
                          </td>
                          <td data-label="Référence">
                            <code>{d.reference}</code>
                          </td>
                          <td data-label="Montant" className="nombre">
                            {prixAbonnement(d.montant)}
                          </td>
                          <td data-label="Statut">
                            <span className={`statut-sobre statut-sobre--${d.statut}`}>{d.statut_libelle}</span>
                            {d.motif_rejet && <div className="sous-info">{d.motif_rejet}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="bloc-options-tarif">
                <h5>Périodes d'abonnement</h5>
                {detail.historique.length === 0 ? (
                  <p className="note-aide">Aucune période enregistrée pour l'instant.</p>
                ) : (
                  <table className="tableau-sobre tableau-sobre-empile">
                    <thead>
                      <tr>
                        <th>Période</th>
                        <th>Formule</th>
                        <th>Nature</th>
                        <th>Moyen</th>
                        <th className="nombre">Montant</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.historique.map((p, i) => (
                        <tr key={i}>
                          <td data-label="Période" className="nowrap">
                            {date(p.date_debut)} → {p.date_fin ? date(p.date_fin) : "sans limite"}
                          </td>
                          <td data-label="Formule">{p.option_libelle || LIBELLES_FORMULE[p.formule] || p.formule}</td>
                          <td data-label="Nature">
                            <span className={`statut-sobre statut-sobre--${p.nature}`}>{p.nature_libelle}</span>
                          </td>
                          <td data-label="Moyen">
                            {p.mode_libelle || "—"}
                            {p.reference && <div className="sous-info">Réf. {p.reference}</div>}
                          </td>
                          <td data-label="Montant" className="nombre">
                            {Number(p.montant) > 0 ? prixAbonnement(p.montant) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
