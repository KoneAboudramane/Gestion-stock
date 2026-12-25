import { useEffect, useState } from "react";
import { ModaleAttributsCourants, ModaleUnitesCourantes } from "../components/CatalogueCourant";
import type { CSSProperties } from "react";

import { api } from "../api";
import type { RoleResume, Session, UtilisateurResume } from "../api";
import ModaleConfirmation from "../components/ModaleConfirmation";
import { useRafraichirDevise } from "../contexts/DeviseContext";
import { useSession } from "../contexts/SessionContext";
import { useSynchro } from "../contexts/SynchroContext";
import {
  lireAbonnementEnAttente,
  soumettreAbonnement,
  type AbonnementEnAttente,
} from "../services/abonnementAdmin";
import {
  definirLogoBoutique,
  ErreurBoutique,
  modifierBoutique,
  obtenirBoutique,
  obtenirLogoBoutique,
  preparerLogo,
  type BoutiqueDetail,
} from "../services/boutique";
import { useRafraichirLogoBoutique } from "../contexts/LogoContext";
import { useRafraichirNomBoutique } from "../contexts/NomBoutiqueContext";
import { definirParametre, ErreurConfiguration, listerParametres } from "../services/configuration";
import {
  CLE_PARAMETRE_DELAI_VERROUILLAGE,
  useDelaiVerrouillage,
  useRafraichirDelaiVerrouillage,
} from "../contexts/VerrouillageContext";
import {
  activerEnLigne,
  lireBoutiqueLocaleEnAttente,
  type BoutiqueLocaleEnAttente,
} from "../services/inscriptionLocale";
import {
  creerAttribut,
  creerUnite,
  ErreurProduit,
  creerValeurAttribut,
  listerAttributs,
  listerValeursAttribut,
  modifierValeurAttribut,
  supprimerValeurAttribut,
  listerUnites,
  modifierAttribut,
  modifierUnite,
  supprimerAttribut,
  supprimerUnite,
  type ReferenceNommee,
  type UniteResume,
} from "../services/produits";
import {
  creerDepot,
  ErreurStock,
  listerDepotsDetail,
  modifierDepot,
  supprimerDepot,
  type DepotResume,
} from "../services/stock";
import { definirEcranVeille, ecranVeilleActif } from "../lib/ecranVeille";
import { appliquerTheme, themeActuel, type Theme } from "../lib/theme";
import { useDevise } from "../contexts/DeviseContext";
import { formaterMontant } from "../lib/formatage";
import { listerClientsDetail } from "../services/clients";
import { listerArticlesBoutique, usagesCatalogue, type UsagesCatalogue } from "../services/produits";
import { depotsSupprimesAvecStock, listerStock, transfererToutLeStock, type DepotSupprimeAvecStock } from "../services/stock";
import { compterEnAttente } from "../sync";
import { CLE_PARAMETRE_FABRICATION_PROPRE } from "../hooks/useFabricationPropre";
import { fabricationPropreActive } from "../services/stock";
import ModaleAbonnement from "../components/ModaleAbonnement";
import { CLE_PARAMETRE_MAJ_VISIBLE_TOUS, ModaleMisesAJour, useMiseAJour, useVoitMisesAJour } from "../components/MisesAJour";
import ModaleAppliMobile from "../components/ModaleAppliMobile";
import { ModaleReinitialisation } from "../components/Reinitialisation";
import ModaleReseauBoutique from "../components/ModaleReseauBoutique";
import { ModaleEtatSauvegarde } from "../components/EtatSauvegarde";
import { etatSauvegarde } from "../services/sauvegarde";
import { api as apiReseau } from "../api/reseauBoutique";
import { estAppliMobile } from "../lib/appliAndroid";
import Icone from "../components/Icone";

/**
 * Port simplifié de client-electron/src/pages/Reglages.tsx. Non repris ici :
 * - Le logo de la boutique : c'est un ImageField (upload multipart) côté
 *   serveur, pas un base64 en JSON comme le stockage local Electron — hors
 *   périmètre de ce premier passage.
 *
 * L'onglet "Paramètres > Général" (clé/valeur) s'appuie sur un nouvel
 * endpoint côté serveur (configuration.Parametre n'avait aucune route REST
 * avant cette page — ajouté dans ce même changement, même permission que le
 * reste de Réglages).
 */

/**
 * Ronds défilants du fond (même patron que Accueil.tsx) : tailles/vitesses/
 * délais variés, trajectoire propre à chacun (départ → arrivée en vw/vh),
 * couleur --cercle-N (index.css — cycle des teintes sémantiques par défaut,
 * réassorti à l'identité propre de certains thèmes comme Orange).
 */
const CERCLES_FOND = [
  { taille: 90, couleur: "var(--cercle-1)", duree: 26, delai: -4, depart: ["-15vw", "10vh"], arrivee: ["115vw", "60vh"] },
  { taille: 60, couleur: "var(--cercle-2)", duree: 22, delai: -15, depart: ["115vw", "70vh"], arrivee: ["-15vw", "15vh"] },
  { taille: 120, couleur: "var(--cercle-3)", duree: 32, delai: -9, depart: ["20vw", "115vh"], arrivee: ["75vw", "-20vh"] },
  { taille: 50, couleur: "var(--cercle-4)", duree: 24, delai: -2, depart: ["70vw", "-15vh"], arrivee: ["15vw", "115vh"] },
  { taille: 75, couleur: "var(--cercle-5)", duree: 28, delai: -20, depart: ["-15vw", "90vh"], arrivee: ["110vw", "20vh"] },
  { taille: 100, couleur: "var(--cercle-6)", duree: 30, delai: -12, depart: ["110vw", "25vh"], arrivee: ["-15vw", "85vh"] },
  { taille: 40, couleur: "var(--cercle-1)", duree: 20, delai: -7, depart: ["40vw", "-15vh"], arrivee: ["85vw", "115vh"] },
  { taille: 65, couleur: "var(--cercle-3)", duree: 25, delai: -16, depart: ["105vw", "45vh"], arrivee: ["-10vw", "55vh"] },
  { taille: 85, couleur: "var(--cercle-4)", duree: 34, delai: -5, depart: ["85vw", "110vh"], arrivee: ["10vw", "-15vh"] },
  { taille: 55, couleur: "var(--cercle-6)", duree: 23, delai: -10, depart: ["-10vw", "35vh"], arrivee: ["105vw", "90vh"] },
] as const;

function formaterDateSynchro(iso: string | null): string {
  if (!iso) return "jamais";
  return new Date(iso).toLocaleString("fr-FR");
}

/** Noms lisibles des types de données synchronisés. */
export const LIBELLES_TABLES_SYNCHRO: Record<string, string> = {
  "comptes.Boutique": "Boutique",
  "catalogue.Categorie": "Catégories",
  "catalogue.Unite": "Unités",
  "catalogue.Produit": "Articles",
  "catalogue.Attribut": "Attributs",
  "catalogue.ValeurAttribut": "Valeurs d'attributs",
  "catalogue.Variante": "Variantes d'articles",
  "catalogue.VarianteValeur": "Variantes d'articles (valeurs)",
  "stock.Depot": "Dépôts",
  "stock.Stock": "Stock",
  "stock.MouvementStock": "Mouvements de stock",
  "stock.TransfertStock": "Transferts",
  "stock.PerteStock": "Pertes",
  "stock.Inventaire": "Inventaires",
  "stock.LigneInventaire": "Lignes d'inventaire",
  "stock.Destockage": "Déstockages",
  "clients.Client": "Clients",
  "clients.Credit": "Crédits clients",
  "clients.PaiementCredit": "Paiements de crédits",
  "ventes.Vente": "Ventes",
  "ventes.LigneVente": "Lignes de vente",
  "ventes.Paiement": "Paiements de ventes",
  "achats.CommandeAchat": "Commandes fournisseurs",
  "achats.LigneAchat": "Lignes de commande",
  "achats.Reception": "Réceptions",
  "fournisseurs.Fournisseur": "Fournisseurs",
  "fournisseurs.DetteFournisseur": "Dettes fournisseurs",
  "configuration.Parametre": "Paramètres",
  "notifications.Notification": "Notifications",
  "notifications.Message": "Messages",
  "tresorerie.MouvementCaisse": "Mouvements de caisse",
  "tresorerie.Depense": "Dépenses",
  "tresorerie.Transfert": "Transferts mobile money",
  "paiements.TransactionMobileMoney": "Paiements mobile money",
  "tresorerie.ClotureCaisse": "Clôtures de caisse",
  "achats.EvenementCommande": "Suivi des commandes",
  "achats.RetourFournisseur": "Retours fournisseurs",
  "achats.LigneRetourFournisseur": "Lignes de retour fournisseur",
  "fournisseurs.PaiementDetteFournisseur": "Remboursements fournisseurs",
  "fournisseurs.EcheanceDette": "Échéanciers fournisseurs",
  "clients.EcheanceCredit": "Échéanciers clients",
  "stock.OperationDestockage": "Opérations de déstockage",
  "stock.ReleveDormants": "Relevés des produits dormants",
};

const LIBELLES_FORMAT_TICKET: Record<string, string> = {
  a4: "Facture A4",
  "80mm": "Ticket 80 mm",
  "58mm": "Ticket 58 mm",
};

const SECTIONS = [
  { cle: "profil", label: "Informations boutique", icone: "boutique" },
  // Patron ou rôle trésorerie (qui peut payer) : filtrée plus bas.
  { cle: "abonnement", label: "Abonnement", icone: "etoile" },
  { cle: "utilisateurs", label: "Utilisateurs & rôles", icone: "clients" },
  { cle: "parametres", label: "Paramètres", icone: "reglages" },
  { cle: "synchronisation", label: "Synchronisation", icone: "synchroniser" },
  { cle: "appli", label: "Appli mobile", icone: "telephone" },
  { cle: "reseau", label: "Réseau de la boutique", icone: "reseau" },
  { cle: "sauvegarde", label: "Sauvegarde", icone: "sauvegarde" },
  // Appli installée seulement (bureau, Android) ; Patron, ou tous si « Montrer à tous » : filtrée plus bas.
  { cle: "misesajour", label: "Mises à jour", icone: "telecharger" },
  // Réservée au Patron (filtrée plus bas) : docs/plan_reinitialisation_boutique.md.
  { cle: "reinitialisation", label: "Réinitialiser la boutique", icone: "recommencer" },
] as const;

type Section = (typeof SECTIONS)[number]["cle"];

function EnteteModale({ titre, onFermer }: { titre: string; onFermer: () => void }) {
  return (
    <div className="modale-entete">
      <h3>{titre}</h3>
      <button type="button" className="lien bouton-retour" onClick={onFermer}>
        ← Retour
      </button>
    </div>
  );
}

// --- Onglet Informations boutique ---

function OngletProfilBoutique({ session, onFermer }: { session: Session; onFermer: () => void }) {
  const peutGerer = !!session.permissions.gerer_utilisateurs_reglages;
  const [boutique, setBoutique] = useState<BoutiqueDetail | null>(null);
  const [logo, setLogo] = useState("");
  const [moi, setMoi] = useState<UtilisateurResume | null>(null);
  const [emailCompte, setEmailCompte] = useState("");
  const [telephoneCompte, setTelephoneCompte] = useState("");
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [depotId, setDepotId] = useState("");
  const [tauxTva, setTauxTva] = useState("");
  const [formatTicket, setFormatTicket] = useState("a4");
  const [modeEdition, setModeEdition] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [chiffres, setChiffres] = useState<{ articles: number; clients: number; utilisateurs: number | null } | null>(null);
  useEffect(() => {
    Promise.all([
      listerArticlesBoutique(session.boutiqueId),
      listerClientsDetail(session.boutiqueId),
      api.comptes.listerUtilisateurs(),
    ]).then(([articles, clients, utilisateurs]) =>
      setChiffres({
        articles: new Set(articles.map((a) => a.produitId)).size,
        clients: clients.length,
        utilisateurs: utilisateurs.succes ? utilisateurs.resultat.length : null,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);
  const rafraichirDevise = useRafraichirDevise();
  const { definirSession } = useSession();
  const rafraichirLogo = useRafraichirLogoBoutique();
  const rafraichirNomBoutique = useRafraichirNomBoutique();

  async function choisirLogo(fichier: File | undefined) {
    if (!fichier) return;
    try {
      setLogo(await preparerLogo(fichier));
    } catch (e) {
      setErreur(e instanceof ErreurBoutique ? e.message : "Image illisible.");
    }
  }

  async function charger() {
    const [boutiqueLocale, resultatUtilisateurs, listeDepots, parametres] = await Promise.all([
      obtenirBoutique(session.boutiqueId),
      api.comptes.listerUtilisateurs(),
      listerDepotsDetail(session.boutiqueId),
      listerParametres(session.boutiqueId),
    ]);
    if (boutiqueLocale) setBoutique(boutiqueLocale);
    setLogo(obtenirLogoBoutique(session.boutiqueId));
    setDepots(listeDepots);
    setTauxTva(parametres.find((p) => p.cle === "taux_tva")?.valeur ?? "");
    setFormatTicket(parametres.find((p) => p.cle === "format_ticket")?.valeur || "a4");
    if (resultatUtilisateurs.succes) {
      const moiTrouve = resultatUtilisateurs.resultat.find((u) => u.id === Number(session.utilisateurId)) ?? null;
      setMoi(moiTrouve);
      setEmailCompte(moiTrouve?.email ?? "");
      setTelephoneCompte(moiTrouve?.telephone ?? "");
      setDepotId(moiTrouve?.depot ?? "");
    }
  }

  useEffect(() => {
    charger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function enregistrer(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (!boutique) return;
    setErreur(null);
    setMessage(null);
    setEnCours(true);
    try {
      try {
        await modifierBoutique(session.boutiqueId, {
          nom: boutique.nom,
          adresse: boutique.adresse,
          telephone: boutique.telephone,
          email: boutique.email,
          devise: boutique.devise,
        });
      } catch (e) {
        setErreur(e instanceof ErreurBoutique ? e.message : "Erreur inattendue.");
        return;
      }
      const tauxSaisi = tauxTva.trim();
      if (tauxSaisi && (Number.isNaN(Number(tauxSaisi)) || Number(tauxSaisi) < 0 || Number(tauxSaisi) > 100)) {
        setErreur("Le taux de TVA doit être un nombre entre 0 et 100.");
        return;
      }
      try {
        await definirParametre(session.boutiqueId, "taux_tva", tauxSaisi);
      } catch (e) {
        setErreur(e instanceof ErreurConfiguration ? e.message : "Erreur inattendue.");
        return;
      }
      try {
        await definirParametre(session.boutiqueId, "format_ticket", formatTicket);
      } catch (e) {
        setErreur(e instanceof ErreurConfiguration ? e.message : "Erreur inattendue.");
        return;
      }
      if (moi) {
        const resultatCompte = await api.comptes.modifierUtilisateur(moi.id, {
          email: emailCompte,
          telephone: telephoneCompte,
          depotId: depotId || null,
        });
        if (!resultatCompte.succes) {
          setErreur(resultatCompte.message);
          return;
        }
        // Le dépôt de vente peut avoir changé : on rafraîchit la session
        // partagée (même appel que rafraichirPermissions au démarrage) pour
        // que Trésorerie/Caisse le reflètent immédiatement, sans rechargement.
        api.auth.rafraichirPermissions(session).then((s) => s && definirSession(s));
      }
      try {
        definirLogoBoutique(session.boutiqueId, logo);
      } catch {
        setErreur("Logo trop lourd pour cet appareil : choisissez une image plus simple.");
        return;
      }
      setMessage("Informations enregistrées.");
      rafraichirDevise();
      rafraichirLogo();
      rafraichirNomBoutique();
      setModeEdition(false);
      charger();
    } finally {
      setEnCours(false);
    }
  }

  const [abonnementOuvert, setAbonnementOuvert] = useState(false);

  function annuler() {
    setErreur(null);
    charger();
    setModeEdition(false);
  }

  if (!boutique) return <p>Chargement…</p>;

  if (!modeEdition) {
    const joursRestants = boutique.dateExpirationAbonnement
      ? Math.ceil((new Date(boutique.dateExpirationAbonnement).getTime() - Date.now()) / 86_400_000)
      : null;
    return (
      <>
        <div className="modale-entete">
          <h3>Informations boutique</h3>
          <div className="actions-formulaire">
            {peutGerer && (
              <button type="button" className="bouton-primaire" onClick={() => setModeEdition(true)}>
                <Icone nom="modifier" /> Modifier
              </button>
            )}
            <button type="button" className="lien bouton-retour" onClick={onFermer}>
              ← Retour
            </button>
          </div>
        </div>
        <div className="modale-corps corps-infos-boutique">
          {message && <div className="message-succes">{message}</div>}
          <section className="bandeau-infos-boutique">
            <div className="cadre-logo-boutique">
              {logo ? (
                <img src={logo} alt={`Logo de ${boutique.nom}`} />
              ) : (
                <div className="logo-boutique-absent">
                  <span className="initiale-logo-boutique">{boutique.nom.charAt(0).toUpperCase()}</span>
                  <span>Aucun logo</span>
                </div>
              )}
            </div>
            <div className="identite-infos-boutique">
              <h2>{boutique.nom}</h2>
              <p>
                {[boutique.adresse, boutique.telephone, boutique.email].filter(Boolean).join(" · ") ||
                  "Coordonnées à compléter"}
              </p>
              <div className="pastilles-infos-boutique">
                <span className="statut-sobre statut-sobre--essai">
                  Formule {boutique.formule === "pro" ? "Pro" : "Essentiel"}
                </span>
                {joursRestants !== null && joursRestants < 0 ? (
                  <span className="statut-sobre statut-sobre--rejetee">Abonnement expiré</span>
                ) : joursRestants !== null && joursRestants <= 15 ? (
                  <span className="statut-sobre statut-sobre--en_attente">Abonnement : {joursRestants} j restants</span>
                ) : (
                  <span className="statut-sobre statut-sobre--validee">Abonnement actif</span>
                )}
                <span className="statut-sobre">Devise {boutique.devise || "—"}</span>
              </div>
              {peutGerer && (
                <button type="button" className="bouton-fiche bouton-logo-boutique" onClick={() => setModeEdition(true)}>
                  {logo ? "Changer le logo" : "Ajouter un logo"}
                </button>
              )}
            </div>
          </section>
          <dl className="statut-activation statut-quatre">
            <div>
              <dt>Articles</dt>
              <dd>{chiffres ? chiffres.articles : "…"}</dd>
            </div>
            <div>
              <dt>Clients</dt>
              <dd>{chiffres ? chiffres.clients : "…"}</dd>
            </div>
            <div>
              <dt>Dépôts</dt>
              <dd>{depots.length}</dd>
            </div>
            <div>
              <dt>Utilisateurs</dt>
              <dd title={chiffres?.utilisateurs === null ? "Connexion internet nécessaire" : undefined}>
                {chiffres ? (chiffres.utilisateurs ?? "—") : "…"}
              </dd>
            </div>
          </dl>
          <div className="grille-fiches-boutique">
            <table className="fiche-boutique">
              <thead>
                <tr>
                  <th colSpan={2}>Coordonnées</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Nom</th>
                  <td>{boutique.nom || "—"}</td>
                </tr>
                <tr>
                  <th scope="row">Adresse</th>
                  <td>{boutique.adresse || "—"}</td>
                </tr>
                <tr>
                  <th scope="row">Téléphone</th>
                  <td>{boutique.telephone || "—"}</td>
                </tr>
                <tr>
                  <th scope="row">Email</th>
                  <td>{boutique.email || "—"}</td>
                </tr>
              </tbody>
            </table>
            <table className="fiche-boutique">
              <thead>
                <tr>
                  <th colSpan={2}>Vente</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Devise</th>
                  <td>{boutique.devise || "—"}</td>
                </tr>
                <tr>
                  <th scope="row">TVA</th>
                  <td>{tauxTva ? `${tauxTva} %` : "Non assujetti"}</td>
                </tr>
                <tr>
                  <th scope="row">Ticket</th>
                  <td>{LIBELLES_FORMAT_TICKET[formatTicket] ?? formatTicket}</td>
                </tr>
              </tbody>
            </table>
            <table className="fiche-boutique">
              <thead>
                <tr>
                  <th colSpan={2}>
                    <span className="titre-fiche-avec-action">
                      Abonnement
                      {session.permissions.gerer_utilisateurs_reglages && (
                        <button type="button" className="bouton-fiche" onClick={() => setAbonnementOuvert(true)}>
                          Gérer l'abonnement →
                        </button>
                      )}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Formule</th>
                  <td>
                    <strong>{boutique.formule === "pro" ? "Pro" : "Essentiel"}</strong>
                    {boutique.essaiFin && (
                      <span className="statut-sobre statut-sobre--essai marge-statut">
                        Essai jusqu'au {new Date(boutique.essaiFin).toLocaleDateString("fr-FR")}
                      </span>
                    )}
                  </td>
                </tr>
                <tr>
                  <th scope="row">Échéance</th>
                  <td>
                    {boutique.dateExpirationAbonnement
                      ? new Date(boutique.dateExpirationAbonnement).toLocaleDateString("fr-FR")
                      : "Sans limite"}
                  </td>
                </tr>
                <tr>
                  <th scope="row">État</th>
                  <td>
                    {joursRestants === null ? (
                      <span className="statut-sobre statut-sobre--validee">Actif</span>
                    ) : joursRestants < 0 ? (
                      <span className="statut-sobre statut-sobre--rejetee">Expiré</span>
                    ) : joursRestants <= 15 ? (
                      <span className="statut-sobre statut-sobre--en_attente">
                        Se termine dans {joursRestants} jour{joursRestants > 1 ? "s" : ""}
                      </span>
                    ) : (
                      <span className="statut-sobre statut-sobre--validee">Actif · {joursRestants} jours restants</span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
            {abonnementOuvert && <ModaleAbonnement session={session} onFermer={() => setAbonnementOuvert(false)} />}
            {moi && (
              <table className="fiche-boutique">
                <thead>
                  <tr>
                    <th colSpan={2}>Mon compte</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Utilisateur</th>
                    <td>{moi.username}</td>
                  </tr>
                  <tr>
                    <th scope="row">Rôle</th>
                    <td>{session.role}</td>
                  </tr>
                  <tr>
                    <th scope="row">Téléphone</th>
                    <td>{moi.telephone || "—"}</td>
                  </tr>
                  <tr>
                    <th scope="row">Code vendeur</th>
                    <td>{session.codeVendeur || "—"}</td>
                  </tr>
                  <tr>
                    <th scope="row">Dépôt de vente</th>
                    <td>{depots.find((d) => d.id === depotId)?.nom || "Aucun"}</td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="modale-entete">
        <h3>Informations boutique</h3>
        <div className="actions-formulaire">
          <button type="button" onClick={annuler}>
            Annuler
          </button>
          <button type="submit" form="form-profil-boutique" className="bouton-primaire" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
          <button type="button" className="lien bouton-retour" onClick={onFermer}>
            ← Retour
          </button>
        </div>
      </div>
      <div className="modale-corps corps-infos-boutique">
        {erreur && <div className="message-erreur">{erreur}</div>}
        <form id="form-profil-boutique" onSubmit={enregistrer} className="formulaire-infos-boutique">

          <section className="section-formulaire-boutique section-logo">
            <h4 className="entete-section-boutique">Logo</h4>
            <div className="corps-section-boutique ligne-logo-formulaire">
              <div className="cadre-logo-boutique">
                {logo ? (
                  <img src={logo} alt={`Logo de ${boutique.nom}`} />
                ) : (
                  <div className="logo-boutique-absent">
                    <span className="initiale-logo-boutique">{boutique.nom.charAt(0).toUpperCase()}</span>
                    <span>Aucun logo</span>
                  </div>
                )}
              </div>
              <div className="actions-logo-formulaire">
                <div className="boutons-logo-formulaire">
                  <label className="bouton-fiche">
                    {logo ? "Changer l'image" : "Choisir une image"}
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={(e) => choisirLogo(e.target.files?.[0])}
                    />
                  </label>
                  {logo && (
                    <button type="button" className="bouton-fiche bouton-fiche--danger" onClick={() => setLogo("")}>
                      Retirer le logo
                    </button>
                  )}
                </div>
                <p className="note-aide">Image PNG ou JPG, carrée de préférence. Elle est réduite automatiquement.</p>
              </div>
            </div>
          </section>

          <section className="section-formulaire-boutique section-boutique">
            <h4 className="entete-section-boutique">Boutique</h4>
            <div className="corps-section-boutique grille-formulaire-boutique">
              <label className="champ-formulaire-boutique">
                <span>Nom de la boutique</span>
                <input value={boutique.nom} onChange={(e) => setBoutique({ ...boutique, nom: e.target.value })} />
              </label>
              <label className="champ-formulaire-boutique">
                <span>Téléphone</span>
                <input
                  type="tel"
                  value={boutique.telephone}
                  onChange={(e) => setBoutique({ ...boutique, telephone: e.target.value })}
                />
              </label>
              <label className="champ-formulaire-boutique">
                <span>Adresse</span>
                <input value={boutique.adresse} onChange={(e) => setBoutique({ ...boutique, adresse: e.target.value })} />
              </label>
              <label className="champ-formulaire-boutique">
                <span>Email</span>
                <input
                  type="email"
                  value={boutique.email}
                  onChange={(e) => setBoutique({ ...boutique, email: e.target.value })}
                />
              </label>
            </div>
          </section>

          <section className="section-formulaire-boutique section-vente">
            <h4 className="entete-section-boutique">Vente</h4>
            <div className="corps-section-boutique grille-formulaire-boutique">
              <label className="champ-formulaire-boutique">
                <span>Devise</span>
                <input value={boutique.devise} onChange={(e) => setBoutique({ ...boutique, devise: e.target.value })} />
              </label>
              <label className="champ-formulaire-boutique">
                <span>Taux de TVA (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  placeholder="Non assujetti"
                  value={tauxTva}
                  onChange={(e) => setTauxTva(e.target.value)}
                />
              </label>
              <label className="champ-formulaire-boutique">
                <span>Format du ticket</span>
                <select value={formatTicket} onChange={(e) => setFormatTicket(e.target.value)}>
                  {Object.entries(LIBELLES_FORMAT_TICKET).map(([valeur, libelle]) => (
                    <option key={valeur} value={valeur}>
                      {libelle}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {moi && (
            <section className="section-formulaire-boutique section-compte">
              <h4 className="entete-section-boutique">
                <span className="titre-fiche-avec-action">
                  Mon compte
                  <span className="infos-compte-formulaire">
                    {moi.username} · {session.role}
                  </span>
                </span>
              </h4>
              <div className="corps-section-boutique grille-formulaire-boutique">
                <label className="champ-formulaire-boutique">
                  <span>Téléphone</span>
                  <input type="tel" value={telephoneCompte} onChange={(e) => setTelephoneCompte(e.target.value)} />
                </label>
                <label className="champ-formulaire-boutique">
                  <span>Email</span>
                  <input type="email" value={emailCompte} onChange={(e) => setEmailCompte(e.target.value)} />
                </label>
                <label className="champ-formulaire-boutique">
                  <span>Dépôt de vente</span>
                  <select value={depotId} onChange={(e) => setDepotId(e.target.value)}>
                    <option value="">Aucun</option>
                    {depots.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nom}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>
          )}
        </form>
      </div>
    </>
  );
}

// --- Onglet Utilisateurs & rôles ---

const CLES_PERMISSIONS: { cle: string; label: string }[] = [
  { cle: "vendre", label: "Vendre / encaisser" },
  { cle: "consulter_stock", label: "Consulter le stock" },
  { cle: "gerer_clients", label: "Gérer les clients" },
  { cle: "gerer_produits_stock_achats", label: "Gérer articles / stock / achats" },
  { cle: "voir_benefices_achat", label: "Voir les bénéfices et prix d'achat" },
  { cle: "modifier_prix", label: "Modifier les prix" },
  { cle: "annuler_vente", label: "Annuler une vente" },
  { cle: "voir_rapports_complets", label: "Voir les rapports complets" },
  { cle: "gerer_utilisateurs_reglages", label: "Gérer les utilisateurs et réglages" },
  { cle: "consulter_tresorerie", label: "Consulter la trésorerie" },
  { cle: "enregistrer_depense", label: "Enregistrer une dépense" },
  { cle: "gerer_tresorerie", label: "Gérer la trésorerie (retraits, apports, rendre l'argent)" },
  { cle: "consulter_comptabilite", label: "Consulter la comptabilité" },
  { cle: "saisir_vente_differee", label: "Saisir une vente faite pendant une coupure (date réelle)" },
];

function CarteRole({
  role,
  nombreUtilisateurs,
  onModifie,
}: {
  role: RoleResume;
  /** Comptes qui ont ce rôle : tant qu'il y en a, le rôle ne peut pas être supprimé. */
  nombreUtilisateurs: number;
  onModifie: () => void;
}) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nouveauNom, setNouveauNom] = useState<string | null>(null);
  const [confirmationSuppression, setConfirmationSuppression] = useState(false);
  // Le code s'appuie sur le nom « Patron » : ni renommé, ni supprimé, ni modifié.
  const estPatron = role.nom === "Patron";

  async function executer(action: () => Promise<{ succes: boolean; message?: string }>) {
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await action();
      if (resultat.succes) {
        setNouveauNom(null);
        onModifie();
      } else setErreur(resultat.message ?? "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  function basculer(cle: string) {
    if (estPatron) return;
    const nouvellesPermissions = { ...role.permissions, [cle]: !role.permissions[cle] };
    executer(() => api.comptes.modifierRole(role.id, nouvellesPermissions));
  }

  function renommer() {
    const nom = (nouveauNom ?? "").trim();
    if (!nom) return setErreur("Indiquez le nom du rôle.");
    if (nom === role.nom) return setNouveauNom(null);
    executer(() => api.comptes.renommerRole(role.id, nom));
  }

  function commencerRenommage() {
    setErreur(null);
    setNouveauNom(role.nom);
  }

  function annulerRenommage() {
    setNouveauNom(null);
    setErreur(null);
  }

  return (
    <div className="detail-produit carte-role">
      <div className="entete-detail">
        {nouveauNom === null ? (
          <h4 className="entete-detail-titre">
            {role.nom}
            <span className="statut-inline">
              {nombreUtilisateurs === 0
                ? "aucun utilisateur"
                : `${nombreUtilisateurs} utilisateur${nombreUtilisateurs > 1 ? "s" : ""}`}
            </span>
          </h4>
        ) : (
          <span className="champ-renommer-role">
            <input
              value={nouveauNom}
              onChange={(e) => setNouveauNom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") renommer();
                if (e.key === "Escape") annulerRenommage();
              }}
              autoFocus
            />
            <button type="button" className="bouton-primaire" disabled={enCours} onClick={renommer}>
              Enregistrer
            </button>
            <button type="button" className="lien" onClick={annulerRenommage}>
              Annuler
            </button>
          </span>
        )}
        {!estPatron && nouveauNom === null && (
          <span className="entete-detail-actions">
            <button type="button" className="lien-icone" title="Renommer" disabled={enCours} onClick={commencerRenommage}>
              <Icone nom="modifier" />
            </button>
            <button
              type="button"
              className="lien-icone"
              title={
                nombreUtilisateurs > 0
                  ? "Des utilisateurs ont ce rôle : changez-leur de rôle avant de le supprimer."
                  : "Supprimer"
              }
              disabled={enCours || nombreUtilisateurs > 0}
              onClick={() => setConfirmationSuppression(true)}
            >
              <Icone nom="supprimer" />
            </button>
          </span>
        )}
      </div>
      {erreur && <div className="message-erreur">{erreur}</div>}
      {estPatron && (
        <p className="note-aide">Le rôle Patron a toutes les permissions et ne peut pas être modifié.</p>
      )}
      <div className="grille-permissions">
        {CLES_PERMISSIONS.map((p) => (
          <label key={p.cle}>
            <input
              type="checkbox"
              checked={!!role.permissions[p.cle]}
              disabled={enCours || estPatron}
              onChange={() => basculer(p.cle)}
            />
            {p.label}
          </label>
        ))}
      </div>
      {confirmationSuppression && (
        <ModaleConfirmation
          titre={`Supprimer le rôle « ${role.nom} » ?`}
          description="Il ne sera plus proposé pour les utilisateurs."
          labelConfirmer="Supprimer"
          dangereux
          onAnnuler={() => setConfirmationSuppression(false)}
          onConfirmer={() => {
            setConfirmationSuppression(false);
            executer(() => api.comptes.supprimerRole(role.id));
          }}
        />
      )}
    </div>
  );
}

/** Nouveau rôle : un nom et ses permissions, éventuellement copiées d'un rôle existant. */
function FormulaireRole({
  roles,
  onAnnuler,
  onCree,
}: {
  roles: RoleResume[];
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const [nom, setNom] = useState("");
  const [modeleId, setModeleId] = useState("");
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  function partirDe(id: string) {
    setModeleId(id);
    const modele = roles.find((r) => r.id === id);
    setPermissions(modele ? { ...modele.permissions } : {});
  }

  async function creer() {
    setErreur(null);
    if (!nom.trim()) return setErreur("Indiquez le nom du rôle.");
    setEnCours(true);
    try {
      const complet = Object.fromEntries(CLES_PERMISSIONS.map((p) => [p.cle, !!permissions[p.cle]]));
      const resultat = await api.comptes.creerRole(nom.trim(), complet);
      if (resultat.succes) onCree();
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="detail-produit carte-role carte-role-nouveau">
      <div className="entete-detail">
        <h4>Nouveau rôle</h4>
        <span className="entete-detail-actions">
          <button type="button" className="bouton-primaire" disabled={enCours} onClick={creer}>
            {enCours ? "Création…" : "Créer le rôle"}
          </button>
          <button type="button" className="lien" onClick={onAnnuler}>
            Annuler
          </button>
        </span>
      </div>
      {erreur && <div className="message-erreur">{erreur}</div>}
      <div className="champs-nouveau-role">
        <label>
          Nom du rôle
          <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="ex. Magasinier, Vendeur…" autoFocus />
        </label>
        <label>
          Partir des permissions de
          <select value={modeleId} onChange={(e) => partirDe(e.target.value)}>
            <option value="">Aucune (tout décoché)</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nom}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grille-permissions">
        {CLES_PERMISSIONS.map((p) => (
          <label key={p.cle}>
            <input
              type="checkbox"
              checked={!!permissions[p.cle]}
              onChange={() => setPermissions((actuel) => ({ ...actuel, [p.cle]: !actuel[p.cle] }))}
            />
            {p.label}
          </label>
        ))}
      </div>
    </div>
  );
}

function genererMotDePasse(): string {
  const caracteres = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let motDePasse = "";
  for (let i = 0; i < 10; i++) {
    motDePasse += caracteres[Math.floor(Math.random() * caracteres.length)];
  }
  return motDePasse;
}

function normaliserPourIdentifiant(valeur: string): string {
  return valeur
    .normalize("NFD")
    .replace(new RegExp("[\\u0300-\\u036f]", "g"), "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function genererNomUtilisateur(prenom: string, nom: string, telephone: string, nomsExistants: Set<string>): string {
  const p = normaliserPourIdentifiant(prenom);
  const n = normaliserPourIdentifiant(nom);
  const base = p && n ? `${p}.${n}` : p || n || "utilisateur";
  if (!nomsExistants.has(base)) return base;

  const chiffresTelephone = telephone.replace(/\D/g, "").slice(-4);
  if (chiffresTelephone) {
    const avecTelephone = `${base}${chiffresTelephone}`;
    if (!nomsExistants.has(avecTelephone)) return avecTelephone;
  }

  let compteur = 2;
  while (nomsExistants.has(`${base}${compteur}`)) compteur += 1;
  return `${base}${compteur}`;
}

function FormulaireUtilisateur({
  roles,
  depots,
  nomsUtilisateursExistants,
  onAnnuler,
  onCree,
}: {
  roles: RoleResume[];
  depots: DepotResume[];
  nomsUtilisateursExistants: Set<string>;
  onAnnuler: () => void;
  onCree: () => void;
}) {
  const [username, setUsername] = useState("");
  const [usernameManuel, setUsernameManuel] = useState(false);
  const [password, setPassword] = useState(() => genererMotDePasse());
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [telephone, setTelephone] = useState("");
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const [depotId, setDepotId] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [utilisateurCree, setUtilisateurCree] = useState<{ username: string; password: string } | null>(null);

  useEffect(() => {
    if (usernameManuel) return;
    setUsername(genererNomUtilisateur(firstName, lastName, telephone, nomsUtilisateursExistants));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstName, lastName, telephone, usernameManuel]);

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (!firstName.trim() || !lastName.trim()) {
      setErreur("Prénom et nom sont obligatoires.");
      return;
    }
    setErreur(null);
    setEnCours(true);
    try {
      const resultat = await api.comptes.creerUtilisateur({
        username,
        password,
        firstName,
        lastName,
        telephone,
        roleId: roleId || null,
        depotId: depotId || null,
      });
      if (resultat.succes) setUtilisateurCree({ username, password });
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
    }
  }

  if (utilisateurCree) {
    return (
      <div className="formulaire-catalogue">
        <h4>Utilisateur créé</h4>
        <p className="note-aide">
          Note ce mot de passe maintenant et transmets-le à {utilisateurCree.username} : il ne sera plus affiché ensuite.
        </p>
        <div className="mot-de-passe-genere">
          <span>{utilisateurCree.username}</span>
          <strong>{utilisateurCree.password}</strong>
        </div>
        <div className="actions-formulaire">
          <button type="button" onClick={onCree}>
            J'ai noté le mot de passe
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={soumettre} className="formulaire-catalogue">
      <h4>Nouvel utilisateur</h4>
      {erreur && <div className="message-erreur">{erreur}</div>}
      <div className="grille-champs">
        <label>
          Prénom
          <input value={firstName} onChange={(e) => setFirstName(e.target.value)} required autoFocus />
        </label>
        <label>
          Nom
          <input value={lastName} onChange={(e) => setLastName(e.target.value)} required />
        </label>
        <label>
          Téléphone
          <input value={telephone} onChange={(e) => setTelephone(e.target.value)} />
        </label>
        <label>
          Nom d'utilisateur
          <div className="champ-mot-de-passe-genere">
            <input
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setUsernameManuel(true);
              }}
            />
            <button
              type="button"
              className="lien-icone"
              title="Revenir à la suggestion automatique"
              onClick={() => {
                setUsernameManuel(false);
                setUsername(genererNomUtilisateur(firstName, lastName, telephone, nomsUtilisateursExistants));
              }}
            >
              ⟳
            </button>
          </div>
        </label>
        <label>
          Mot de passe
          <div className="champ-mot-de-passe-genere">
            <input value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="lien" onClick={() => setPassword(genererMotDePasse())}>
              Régénérer
            </button>
          </div>
        </label>
        <label>
          Rôle
          <select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nom}
              </option>
            ))}
          </select>
        </label>
        <label>
          Dépôt assigné
          <select value={depotId} onChange={(e) => setDepotId(e.target.value)}>
            <option value=""></option>
            {depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nom}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="actions-formulaire">
        <button type="button" onClick={onAnnuler}>
          Annuler
        </button>
        <button type="submit" disabled={enCours}>
          {enCours ? "Création…" : "Créer"}
        </button>
      </div>
    </form>
  );
}

function LigneUtilisateur({
  index,
  utilisateur,
  roles,
  depots,
  onModifie,
}: {
  index: number;
  utilisateur: UtilisateurResume;
  roles: RoleResume[];
  depots: DepotResume[];
  onModifie: () => void;
}) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nouveauMotDePasse, setNouveauMotDePasse] = useState<string | null>(null);
  const [confirmationSuppression, setConfirmationSuppression] = useState(false);
  const roleActuel = roles.find((r) => r.id === utilisateur.role);
  const [code, setCode] = useState(utilisateur.code_vendeur);

  useEffect(() => setCode(utilisateur.code_vendeur), [utilisateur.code_vendeur]);

  async function reinitialiserMotDePasse() {
    setEnCours(true);
    setErreur(null);
    try {
      const motDePasse = genererMotDePasse();
      const resultat = await api.comptes.modifierUtilisateur(utilisateur.id, { password: motDePasse });
      if (resultat.succes) setNouveauMotDePasse(motDePasse);
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
    }
  }

  async function changerRole(nouveauRoleId: string) {
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await api.comptes.modifierUtilisateur(utilisateur.id, { roleId: nouveauRoleId || null });
      if (resultat.succes) onModifie();
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
    }
  }

  async function changerCode() {
    const nouveau = code.trim().toUpperCase();
    if (!nouveau || nouveau === utilisateur.code_vendeur) {
      setCode(utilisateur.code_vendeur);
      return;
    }
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await api.comptes.modifierUtilisateur(utilisateur.id, { codeVendeur: nouveau });
      if (resultat.succes) onModifie();
      else {
        setErreur(resultat.message);
        setCode(utilisateur.code_vendeur);
      }
    } finally {
      setEnCours(false);
    }
  }

  async function changerDepot(nouveauDepotId: string) {
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await api.comptes.modifierUtilisateur(utilisateur.id, { depotId: nouveauDepotId || null });
      if (resultat.succes) onModifie();
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
    }
  }

  async function basculerActif() {
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await api.comptes.modifierUtilisateur(utilisateur.id, { isActive: !utilisateur.is_active });
      if (resultat.succes) onModifie();
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
    }
  }

  async function supprimer() {
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await api.comptes.supprimerUtilisateur(utilisateur.id);
      if (resultat.succes) onModifie();
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
      setConfirmationSuppression(false);
    }
  }

  return (
    <tr>
      <td data-label="N°">{index + 1}</td>
      <td data-label="Utilisateur">{utilisateur.username}</td>
      <td data-label="Code">
        <input
          className="champ-code-vendeur"
          value={code}
          maxLength={6}
          disabled={enCours}
          title="Dans les numéros de ses ventes et commandes (ex. VTE-20261002-AKO-0001)"
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onBlur={changerCode}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </td>
      <td data-label="Nom">
        {utilisateur.first_name} {utilisateur.last_name}
      </td>
      <td data-label="Téléphone">{utilisateur.telephone || ""}</td>
      <td data-label="Changer de rôle">
        {roleActuel?.nom === "Patron" ? (
          <span title="Le rôle Patron ne peut pas être retiré.">Patron</span>
        ) : (
          <select value={utilisateur.role ?? ""} disabled={enCours} onChange={(e) => changerRole(e.target.value)}>
            <option value=""></option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nom}
              </option>
            ))}
          </select>
        )}
        {erreur && <div className="message-erreur">{erreur}</div>}
      </td>
      <td data-label="Dépôt">
        <select value={utilisateur.depot ?? ""} disabled={enCours} onChange={(e) => changerDepot(e.target.value)}>
          <option value=""></option>
          {depots.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nom}
            </option>
          ))}
        </select>
      </td>
      <td data-label="Statut">
        <button type="button" disabled={enCours} onClick={basculerActif}>
          {utilisateur.is_active ? "Actif" : "Inactif"}
        </button>
      </td>
      <td data-label="Mot de passe">
        {nouveauMotDePasse ? (
          <div className="mot-de-passe-genere mot-de-passe-genere-ligne">
            <strong>{nouveauMotDePasse}</strong>
            <button type="button" className="lien" onClick={() => setNouveauMotDePasse(null)}>
              OK, noté
            </button>
          </div>
        ) : (
          <button type="button" className="lien-icone" title="Réinitialiser le mot de passe" disabled={enCours} onClick={reinitialiserMotDePasse}>
            <Icone nom="cle" />
          </button>
        )}
        {confirmationSuppression ? (
          <div className="confirmation-retrait">
            <span>Confirmer ?</span>
            <button type="button" disabled={enCours} onClick={() => setConfirmationSuppression(false)}>
              Non
            </button>
            <button type="button" disabled={enCours} onClick={supprimer}>
              {enCours ? "…" : "Oui"}
            </button>
          </div>
        ) : (
          <button type="button" className="lien-icone" title="Retirer" disabled={enCours} onClick={() => setConfirmationSuppression(true)}>
            <Icone nom="fermer" />
          </button>
        )}
      </td>
    </tr>
  );
}

const SOUS_ONGLETS_UTILISATEURS = [
  { cle: "roles", label: "Rôles" },
  { cle: "utilisateurs", label: "Utilisateurs" },
] as const;

type SousOngletUtilisateurs = (typeof SOUS_ONGLETS_UTILISATEURS)[number]["cle"];

function OngletUtilisateursRoles({ session }: { session: Session }) {
  const peutGerer = !!session.permissions.gerer_utilisateurs_reglages;
  const [sousOnglet, setSousOnglet] = useState<SousOngletUtilisateurs>("roles");
  const [roles, setRoles] = useState<RoleResume[]>([]);
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [utilisateurs, setUtilisateurs] = useState<UtilisateurResume[]>([]);
  // Nombre de comptes par rôle, y compris celui de l'utilisateur connecté.
  const [comptesParRole, setComptesParRole] = useState<Map<string, number>>(new Map());
  // Formule Essentiel avec plus de 2 comptes actifs (ex. après un passage de Pro à Essentiel).
  const [comptesEnTrop, setComptesEnTrop] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);
  const [afficherForm, setAfficherForm] = useState(false);
  const [afficherFormRole, setAfficherFormRole] = useState(false);

  async function rafraichir() {
    setErreur(null);
    const resultatRoles = await api.comptes.listerRoles();
    if (resultatRoles.succes) setRoles(resultatRoles.resultat);
    else setErreur(resultatRoles.message);

    setDepots(await listerDepotsDetail(session.boutiqueId));

    const resultatUtilisateurs = await api.comptes.listerUtilisateurs();
    if (resultatUtilisateurs.succes) {
      const compteur = new Map<string, number>();
      for (const u of resultatUtilisateurs.resultat) {
        if (u.role) compteur.set(u.role, (compteur.get(u.role) ?? 0) + 1);
      }
      setComptesParRole(compteur);
      const boutique = await obtenirBoutique(session.boutiqueId);
      const actifs = resultatUtilisateurs.resultat.filter((u) => u.is_active).length;
      setComptesEnTrop(boutique?.formule === "essentiel" ? Math.max(0, actifs - 2) : 0);
      // Le Patron connecté gère ses propres infos dans l'onglet "Informations
      // boutique", pas dans cette liste des utilisateurs qu'il a créés.
      setUtilisateurs(resultatUtilisateurs.resultat.filter((u) => u.id !== Number(session.utilisateurId)));
    } else setErreur(resultatUtilisateurs.message);
  }

  useEffect(() => {
    if (!peutGerer) return;
    rafraichir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peutGerer]);

  if (!peutGerer) {
    return <p className="note-aide">Réservé au Patron.</p>;
  }

  if (afficherForm) {
    return (
      <div>
        <FormulaireUtilisateur
          roles={roles}
          depots={depots}
          nomsUtilisateursExistants={new Set([session.username.toLowerCase(), ...utilisateurs.map((u) => u.username.toLowerCase())])}
          onAnnuler={() => setAfficherForm(false)}
          onCree={() => {
            setAfficherForm(false);
            rafraichir();
          }}
        />
      </div>
    );
  }

  return (
    <>

      <div className="modale-avec-menu">
        <nav className="menu-modale">
          {SOUS_ONGLETS_UTILISATEURS.map((o) => (
            <button key={o.cle} type="button" className={sousOnglet === o.cle ? "actif" : ""} onClick={() => setSousOnglet(o.cle)}>
              <span className="icone-menu-modale">{o.cle === "roles" ? <Icone nom="bouclier" /> : <Icone nom="clients" />}</span>
              {o.label}
              <span className="compteur-menu-modale">{o.cle === "roles" ? roles.length : utilisateurs.length}</span>
            </button>
          ))}
        </nav>
        <div className="modale-corps">
          {erreur && (
            <div className="bloc-hors-ligne">
              <span>
                Cette partie se gère en ligne : vérifiez votre connexion internet.
                <br />
                <span className="sous-info">{erreur}</span>
              </span>
              <button type="button" onClick={rafraichir}>
                ⟳ Réessayer
              </button>
            </div>
          )}
          {sousOnglet === "roles" && (
            <>
              <div className="barre-actions">
                <span className="actions-ligne">
                  <button
                    type="button"
                    className="bouton-ajouter-variante"
                    onClick={() => setAfficherFormRole(true)}
                    disabled={!!erreur || afficherFormRole}
                  >
                    + Nouveau rôle
                  </button>
                </span>
              </div>
              <div className="liste-roles">
                {afficherFormRole && (
                  <FormulaireRole
                    roles={roles}
                    onAnnuler={() => setAfficherFormRole(false)}
                    onCree={() => {
                      setAfficherFormRole(false);
                      rafraichir();
                    }}
                  />
                )}
                {roles.map((r) => (
                  <CarteRole
                    key={r.id}
                    role={r}
                    nombreUtilisateurs={comptesParRole.get(r.id) ?? 0}
                    onModifie={rafraichir}
                  />
                ))}
              </div>
            </>
          )}
          {sousOnglet === "utilisateurs" && (
            <>
              {comptesEnTrop > 0 && (
                <div className="message-avertissement-reserve">
                  Formule Essentiel : 2 comptes actifs au plus (le Patron + 1). Mettez {comptesEnTrop} compte
                  {comptesEnTrop > 1 ? "s" : ""} en pause (bouton « Actif »), ou passez à la formule Pro.
                </div>
              )}
              <div className="barre-actions">
                <span className="actions-ligne">
                  <button type="button" className="bouton-ajouter-variante" onClick={() => setAfficherForm(true)} disabled={!!erreur}>
                    + Nouvel utilisateur
                  </button>
                </span>
              </div>
              <div className="zone-tableau-scroll zone-commandes-fiche">
                <table className="tableau-catalogue carte-mobile">
                  <thead>
                    <tr>
                      <th>N°</th>
                      <th>Utilisateur</th>
                      <th title="Dans les numéros de ses ventes et commandes">Code</th>
                      <th>Nom</th>
                      <th>Téléphone</th>
                      <th>Rôle</th>
                      <th>Dépôt</th>
                      <th>Statut</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {utilisateurs.map((u, index) => (
                      <LigneUtilisateur key={u.id} index={index} utilisateur={u} roles={roles} depots={depots} onModifie={rafraichir} />
                    ))}
                    {utilisateurs.length === 0 && (
                      <tr>
                        <td colSpan={9} className="liste-vide">
                          {erreur ? "Liste indisponible hors ligne." : "Aucun utilisateur."}
                        </td>
                      </tr>
                    )}
                    {Array.from({ length: Math.max(0, 10 - Math.max(1, utilisateurs.length)) }).map((_, i) => (
                      <tr key={`vide-${i}`} className="ligne-groupe-vide">
                        <td data-label="N°">&nbsp;</td>
                        <td data-label="Utilisateur">&nbsp;</td>
                        <td data-label="Code">&nbsp;</td>
                        <td data-label="Nom">&nbsp;</td>
                        <td data-label="Téléphone">&nbsp;</td>
                        <td data-label="Rôle">&nbsp;</td>
                        <td data-label="Dépôt">&nbsp;</td>
                        <td data-label="Statut">&nbsp;</td>
                        <td data-label="Actions">&nbsp;</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

// --- Onglet Paramètres > Général ---

const OPTIONS_DELAI_VERROUILLAGE = [
  { valeur: "1", label: "1 minute" },
  { valeur: "2", label: "2 minutes" },
  { valeur: "5", label: "5 minutes" },
  { valeur: "10", label: "10 minutes" },
  { valeur: "15", label: "15 minutes" },
  { valeur: "30", label: "30 minutes" },
  { valeur: "0", label: "Jamais" },
];

function OngletParametresGeneral({ session }: { session: Session }) {
  const [theme, setTheme] = useState<Theme>(() => themeActuel());
  const [ecranVeille, setEcranVeille] = useState(() => ecranVeilleActif());
  const peutGerer = !!session.permissions.gerer_utilisateurs_reglages;
  const delaiVerrouillage = useDelaiVerrouillage();
  const rafraichirDelaiVerrouillage = useRafraichirDelaiVerrouillage();
  const [enregistrementDelai, setEnregistrementDelai] = useState(false);
  const [fabricationPropre, setFabricationPropre] = useState<boolean | null>(null);
  const [enregistrementFabrication, setEnregistrementFabrication] = useState(false);
  const [erreurFabrication, setErreurFabrication] = useState<string | null>(null);

  const [enregistre, setEnregistre] = useState(false);
  function signalerEnregistre() {
    setEnregistre(true);
    window.setTimeout(() => setEnregistre(false), 2000);
  }

  // « Montrer les nouvelles versions à tous » (components/MisesAJour.tsx).
  const [majTous, setMajTous] = useState<boolean | null>(null);
  const [enregistrementMaj, setEnregistrementMaj] = useState(false);
  const [erreurMaj, setErreurMaj] = useState<string | null>(null);
  useEffect(() => {
    listerParametres(session.boutiqueId)
      .then((ps) => setMajTous(ps.some((p) => p.cle === CLE_PARAMETRE_MAJ_VISIBLE_TOUS && p.valeur === "1")))
      .catch(() => setMajTous(false));
  }, [session.boutiqueId]);
  async function changerMajTous(actif: boolean) {
    setEnregistrementMaj(true);
    setErreurMaj(null);
    try {
      await definirParametre(session.boutiqueId, CLE_PARAMETRE_MAJ_VISIBLE_TOUS, actif ? "1" : "0");
      setMajTous(actif);
      signalerEnregistre();
    } catch (e) {
      setErreurMaj(e instanceof ErreurConfiguration ? e.message : "Erreur inattendue.");
    } finally {
      setEnregistrementMaj(false);
    }
  }

  function changerTheme(nouveauTheme: Theme) {
    signalerEnregistre();
    appliquerTheme(nouveauTheme);
    setTheme(nouveauTheme);
  }

  function changerEcranVeille(actif: boolean) {
    definirEcranVeille(actif);
    setEcranVeille(actif);
    signalerEnregistre();
  }

  async function changerDelaiVerrouillage(valeur: string) {
    setEnregistrementDelai(true);
    try {
      await definirParametre(session.boutiqueId, CLE_PARAMETRE_DELAI_VERROUILLAGE, valeur);
      rafraichirDelaiVerrouillage();
      signalerEnregistre();
    } finally {
      setEnregistrementDelai(false);
    }
  }

  useEffect(() => {
    fabricationPropreActive(session.boutiqueId).then(setFabricationPropre);
  }, [session.boutiqueId]);

  async function changerFabricationPropre(active: boolean) {
    setEnregistrementFabrication(true);
    setErreurFabrication(null);
    try {
      await definirParametre(session.boutiqueId, CLE_PARAMETRE_FABRICATION_PROPRE, active ? "1" : "0");
      setFabricationPropre(active);
      signalerEnregistre();
    } catch (e) {
      setErreurFabrication(e instanceof ErreurConfiguration ? e.message : "Erreur inattendue.");
    } finally {
      setEnregistrementFabrication(false);
    }
  }

  return (
    <div className="reglage-catalogue">
      {enregistre && <div className="toast-enregistre">Enregistré ✓</div>}
      {peutGerer && (
        <div className="bloc-apparence">
          <h3>Approvisionnement</h3>
          {erreurFabrication && <div className="message-erreur">{erreurFabrication}</div>}
          <label className="option-fabrication-propre">
            <input
              type="checkbox"
              checked={!!fabricationPropre}
              disabled={fabricationPropre === null || enregistrementFabrication}
              onChange={(e) => changerFabricationPropre(e.target.checked)}
            />
            <span>
              Ma boutique fabrique ses propres produits
              <span className="note-aide">
                À cocher si vous fabriquez vous-même ce que vous vendez (pain, savon, couture…) : vous pourrez
                ajouter du stock directement. Sinon, le stock s'ajoute en réceptionnant vos achats auprès de vos
                fournisseurs.
              </span>
            </span>
          </label>
        </div>
      )}
      {peutGerer && (
        <div className="bloc-apparence">
          <h3>Mises à jour de l'application</h3>
          {erreurMaj && <div className="message-erreur">{erreurMaj}</div>}
          <label className="option-fabrication-propre">
            <input
              type="checkbox"
              checked={!!majTous}
              disabled={majTous === null || enregistrementMaj}
              onChange={(e) => changerMajTous(e.target.checked)}
            />
            <span>
              Montrer les nouvelles versions à tous les utilisateurs
              <span className="note-aide">
                Par défaut, seul le Patron est prévenu quand une nouvelle version de l'appli est disponible. Cochez
                pour que les autres utilisateurs (caisse sur un autre ordinateur, téléphone…) la voient aussi et
                puissent la télécharger.
              </span>
            </span>
          </label>
        </div>
      )}
      {peutGerer && (
        <div className="bloc-apparence">
          <h3>Verrouillage automatique</h3>
          <p className="note-aide">
            Verrouille l'application après une période d'inactivité, pour protéger l'accès si un poste reste ouvert.
          </p>
          <div className="bascule-vue bascule-delai" role="group" aria-label="Délai de verrouillage">
            {OPTIONS_DELAI_VERROUILLAGE.map((o) => (
              <button
                key={o.valeur}
                type="button"
                className={String(delaiVerrouillage) === o.valeur ? "actif" : ""}
                disabled={enregistrementDelai}
                onClick={() => changerDelaiVerrouillage(o.valeur)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="bloc-apparence">
        <h3>Écran de veille</h3>
        <label className="option-fabrication-propre">
          <input type="checkbox" checked={ecranVeille} onChange={(e) => changerEcranVeille(e.target.checked)} />
          <span>
            Afficher un écran de veille quand l'application est verrouillée
            <span className="note-aide">
              Logo et nom de la boutique, heure et date. Un clic ou une touche affiche le mot de passe. Réglage
              propre à cet appareil.
            </span>
          </span>
        </label>
      </div>
      <div className="bloc-apparence">
        <h3>Thème</h3>
        <div className="groupe-theme">
          {THEMES_DISPONIBLES.map((t) => (
            <button
              key={t.valeur}
              type="button"
              className={`bouton-theme ${theme === t.valeur ? "actif" : ""}`}
              onClick={() => changerTheme(t.valeur)}
            >
              <span className="apercu-theme" aria-hidden="true">
                {t.couleurs.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Thèmes proposés, avec un aperçu de leurs trois couleurs (fond, accent, surface). */
const THEMES_DISPONIBLES: { valeur: Theme; label: string; couleurs: string[] }[] = [
  { valeur: "nafa", label: "Nafa", couleurs: ["#fffdfa", "#c2410c", "#e7e1d8"] },
  { valeur: "clair", label: "Clair", couleurs: ["#ffffff", "#2563eb", "#e2e8f0"] },
  { valeur: "sombre", label: "Sombre", couleurs: ["#0f172a", "#3b82f6", "#1e293b"] },
  { valeur: "nuit", label: "Nuit", couleurs: ["#050505", "#f59e0b", "#1a1a1a"] },
  { valeur: "orange", label: "Orange", couleurs: ["#fff7ed", "#ea580c", "#fdba74"] },
  { valeur: "vert", label: "Vert", couleurs: ["#f0fdf4", "#16a34a", "#86efac"] },
  { valeur: "bleu", label: "Bleu", couleurs: ["#eff6ff", "#1d4ed8", "#93c5fd"] },
  { valeur: "gris", label: "Gris", couleurs: ["#f8fafc", "#475569", "#cbd5e1"] },
];

// --- Onglet Paramètres > Unités ---

function OngletUnites({ session }: { session: Session }) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const [unites, setUnites] = useState<UniteResume[]>([]);
  const [nom, setNom] = useState("");
  const [abreviation, setAbreviation] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enEditionId, setEnEditionId] = useState<string | null>(null);
  const [nomEdition, setNomEdition] = useState("");
  const [abreviationEdition, setAbreviationEdition] = useState("");
  const [confirmationSuppressionId, setConfirmationSuppressionId] = useState<string | null>(null);
  const [courantesOuvert, setCourantesOuvert] = useState(false);
  const [usages, setUsages] = useState<UsagesCatalogue | null>(null);
  useEffect(() => {
    usagesCatalogue(session.boutiqueId).then(setUsages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);

  async function rafraichir() {
    setUnites(await listerUnites(session.boutiqueId));
  }
  useEffect(() => {
    rafraichir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ajouter(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (!nom.trim()) return;
    try {
      await creerUnite(session.boutiqueId, nom.trim(), abreviation.trim());
      setNom("");
      setAbreviation("");
      setErreur(null);
      rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    }
  }

  function commencerEdition(u: UniteResume) {
    setEnEditionId(u.id);
    setNomEdition(u.nom);
    setAbreviationEdition(u.abreviation);
  }

  async function enregistrerEdition(id: string) {
    if (!nomEdition.trim()) return;
    try {
      await modifierUnite(id, { nom: nomEdition.trim(), abreviation: abreviationEdition.trim() });
      setEnEditionId(null);
      rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    }
  }

  async function supprimer(id: string) {
    try {
      await supprimerUnite(id);
      setConfirmationSuppressionId(null);
      rafraichir();
    } catch (e) {
      setConfirmationSuppressionId(null);
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    }
  }

  return (
    <div className="reglage-catalogue">
      {peutGerer && (
        <form onSubmit={ajouter} className="formulaire-inline barre-actions-fixe">
          <input placeholder="Nouvelle unité" value={nom} onChange={(e) => setNom(e.target.value)} />
          <input placeholder="Abréviation" value={abreviation} onChange={(e) => setAbreviation(e.target.value)} style={{ width: "100px" }} />
          <button type="submit">Ajouter</button>
          <button type="button" className="bouton-courants" onClick={() => setCourantesOuvert(true)}>
            <Icone nom="ajouter" /> Unités courantes
          </button>
        </form>
      )}
      {courantesOuvert && (
        <ModaleUnitesCourantes
          session={session}
          existantes={unites.map((u) => u.nom)}
          onFermer={() => setCourantesOuvert(false)}
          onAjoute={rafraichir}
        />
      )}
      {erreur && <div className="message-erreur">{erreur}</div>}
      <div className="zone-tableau-scroll zone-commandes-fiche">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>Unité</th>
              <th>Abréviation</th>
              <th>Articles qui l'utilisent</th>
              {peutGerer && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {unites.map((u) =>
              enEditionId === u.id ? (
                <tr key={u.id}>
                  <td data-label="Unité">
                    <input value={nomEdition} onChange={(e) => setNomEdition(e.target.value)} autoFocus />
                  </td>
                  <td data-label="Abréviation">
                    <input value={abreviationEdition} onChange={(e) => setAbreviationEdition(e.target.value)} style={{ width: "100px" }} />
                  </td>
                  <td data-label="Articles qui l'utilisent">{usages?.unites[u.id] ?? 0}</td>
                  <td data-label="Actions">
                    <span className="actions-ligne">
                      <button type="button" onClick={() => setEnEditionId(null)}>
                        Annuler
                      </button>
                      <button type="button" className="bouton-primaire" onClick={() => enregistrerEdition(u.id)}>
                        Enregistrer
                      </button>
                    </span>
                  </td>
                </tr>
              ) : (
                <tr key={u.id}>
                  <td data-label="Unité">{u.nom}</td>
                  <td data-label="Abréviation">{u.abreviation || "—"}</td>
                  <td data-label="Articles qui l'utilisent">{usages ? (usages.unites[u.id] ?? 0) : "…"}</td>
                  {peutGerer && (
                    <td data-label="Actions">
                      <span className="actions-ligne">
                        <button type="button" className="lien-icone" title="Modifier" onClick={() => commencerEdition(u)}>
                          <Icone nom="modifier" />
                        </button>
                        <button
                          type="button"
                          className="lien-icone lien-icone-danger"
                          title={(usages?.unites[u.id] ?? 0) > 0 ? "Utilisée par des articles" : "Supprimer"}
                          onClick={() => setConfirmationSuppressionId(u.id)}
                        >
                          <Icone nom="supprimer" />
                        </button>
                      </span>
                    </td>
                  )}
                </tr>
              ),
            )}
            {unites.length === 0 && (
              <tr>
                <td colSpan={4} className="liste-vide">
                  Aucune unité.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {confirmationSuppressionId && (
        <ModaleConfirmation
          titre="Supprimer cette unité ?"
          description={
            (usages?.unites[confirmationSuppressionId] ?? 0) > 0
              ? `Attention : ${usages?.unites[confirmationSuppressionId]} article(s) utilisent cette unité ; ils n'en auront plus.`
              : "Aucun article n'utilise cette unité."
          }
          labelConfirmer="Supprimer"
          dangereux
          onAnnuler={() => setConfirmationSuppressionId(null)}
          onConfirmer={() => supprimer(confirmationSuppressionId)}
        />
      )}
    </div>
  );
}

// --- Onglet Paramètres > Attributs ---

function OngletAttributs({ session }: { session: Session }) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const [attributs, setAttributs] = useState<ReferenceNommee[]>([]);
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enEditionId, setEnEditionId] = useState<string | null>(null);
  const [nomEdition, setNomEdition] = useState("");
  const [confirmationSuppressionId, setConfirmationSuppressionId] = useState<string | null>(null);
  const [courantsOuvert, setCourantsOuvert] = useState(false);
  const [valeurs, setValeurs] = useState<Record<string, { id: string; valeur: string }[]>>({});
  const [nouvelleValeur, setNouvelleValeur] = useState<Record<string, string>>({});
  const [valeurEdition, setValeurEdition] = useState<{ id: string; texte: string } | null>(null);
  async function chargerValeurs(liste: { id: string }[]) {
    const parAttribut: Record<string, { id: string; valeur: string }[]> = {};
    for (const a of liste) parAttribut[a.id] = await listerValeursAttribut(a.id);
    setValeurs(parAttribut);
  }
  useEffect(() => {
    chargerValeurs(attributs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attributs]);

  async function ajouterValeur(attributId: string) {
    const texte = (nouvelleValeur[attributId] ?? "").trim();
    if (!texte) return;
    const message = await (async () => {
      try {
        await creerValeurAttribut(attributId, texte);
        return null;
      } catch (e) {
        return e instanceof ErreurProduit ? e.message : "Erreur inattendue.";
      }
    })();
    if (message) setErreur(message);
    else {
      setNouvelleValeur({ ...nouvelleValeur, [attributId]: "" });
      chargerValeurs(attributs);
    }
  }

  async function renommerValeur() {
    if (!valeurEdition || !valeurEdition.texte.trim()) return;
    const message = await (async () => {
      try {
        await modifierValeurAttribut(valeurEdition.id, valeurEdition.texte.trim());
        return null;
      } catch (e) {
        return e instanceof ErreurProduit ? e.message : "Erreur inattendue.";
      }
    })();
    if (message) setErreur(message);
    else {
      setValeurEdition(null);
      chargerValeurs(attributs);
    }
  }

  async function retirerValeur(id: string) {
    const message = await (async () => {
      try {
        await supprimerValeurAttribut(id);
        return null;
      } catch (e) {
        return e instanceof ErreurProduit ? e.message : "Erreur inattendue.";
      }
    })();
    if (message) setErreur(message);
    else chargerValeurs(attributs);
  }
  const [usages, setUsages] = useState<UsagesCatalogue | null>(null);
  useEffect(() => {
    usagesCatalogue(session.boutiqueId).then(setUsages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId]);

  async function rafraichir() {
    setAttributs(await listerAttributs(session.boutiqueId));
  }
  useEffect(() => {
    rafraichir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ajouter(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (!nom.trim()) return;
    try {
      await creerAttribut(session.boutiqueId, nom.trim());
      setNom("");
      setErreur(null);
      rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    }
  }

  function commencerEdition(a: ReferenceNommee) {
    setEnEditionId(a.id);
    setNomEdition(a.nom);
  }

  async function enregistrerEdition(id: string) {
    if (!nomEdition.trim()) return;
    try {
      await modifierAttribut(id, nomEdition.trim());
      setEnEditionId(null);
      rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    }
  }

  async function supprimer(id: string) {
    try {
      await supprimerAttribut(id);
      setConfirmationSuppressionId(null);
      rafraichir();
    } catch (e) {
      setConfirmationSuppressionId(null);
      setErreur(e instanceof ErreurProduit ? e.message : "Erreur inattendue.");
    }
  }

  return (
    <div className="reglage-catalogue">
      {peutGerer && (
        <form onSubmit={ajouter} className="formulaire-inline barre-actions-fixe">
          <input placeholder="Nouvel attribut (ex. Couleur)" value={nom} onChange={(e) => setNom(e.target.value)} />
          <button type="submit">Ajouter</button>
          <button type="button" className="bouton-courants" onClick={() => setCourantsOuvert(true)}>
            <Icone nom="ajouter" /> Attributs courants
          </button>
        </form>
      )}
      {courantsOuvert && (
        <ModaleAttributsCourants
          session={session}
          attributs={attributs}
          valeurs={valeurs}
          onFermer={() => setCourantsOuvert(false)}
          onAjoute={rafraichir}
        />
      )}
      {erreur && <div className="message-erreur">{erreur}</div>}
      <p className="note-aide">
        Les valeurs de chaque attribut (ex. Rouge, Bleu pour Couleur) se gèrent dans la colonne « Valeurs » : « + valeur »
        pour en ajouter, un clic sur une valeur pour la renommer, × pour la retirer.
      </p>
      <div className="zone-tableau-scroll zone-commandes-fiche">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>Attribut</th>
              <th>Valeurs</th>
              <th>Articles qui l'utilisent</th>
              {peutGerer && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {attributs.map((a) =>
              enEditionId === a.id ? (
                <tr key={a.id}>
                  <td data-label="Attribut">
                    <input value={nomEdition} onChange={(e) => setNomEdition(e.target.value)} autoFocus />
                  </td>
                  <td data-label="Valeurs">{(valeurs[a.id] ?? []).map((v) => v.valeur).join(", ") || "—"}</td>
                  <td data-label="Articles qui l'utilisent">{usages?.attributs[a.id] ?? 0}</td>
                  <td data-label="Actions">
                    <span className="actions-ligne">
                      <button type="button" onClick={() => setEnEditionId(null)}>
                        Annuler
                      </button>
                      <button type="button" className="bouton-primaire" onClick={() => enregistrerEdition(a.id)}>
                        Enregistrer
                      </button>
                    </span>
                  </td>
                </tr>
              ) : (
                <tr key={a.id}>
                  <td data-label="Attribut">{a.nom}</td>
                  <td data-label="Valeurs">
                    <span className="pastilles-valeurs">
                      {(valeurs[a.id] ?? []).map((v) =>
                        valeurEdition?.id === v.id ? (
                          <input
                            key={v.id}
                            className="pastille-edition"
                            value={valeurEdition.texte}
                            autoFocus
                            onChange={(e) => setValeurEdition({ id: v.id, texte: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") renommerValeur();
                              if (e.key === "Escape") setValeurEdition(null);
                            }}
                            onBlur={() => setValeurEdition(null)}
                          />
                        ) : (
                          <span key={v.id} className="pastille-valeur">
                            <span
                              title={peutGerer ? "Cliquer pour renommer" : undefined}
                              onClick={() => peutGerer && setValeurEdition({ id: v.id, texte: v.valeur })}
                            >
                              {v.valeur}
                            </span>
                            {peutGerer && (
                              <button type="button" title="Retirer cette valeur" onClick={() => retirerValeur(v.id)}>
                                ×
                              </button>
                            )}
                          </span>
                        ),
                      )}
                      {peutGerer && (
                        <input
                          className="pastille-ajout"
                          placeholder="+ valeur"
                          value={nouvelleValeur[a.id] ?? ""}
                          onChange={(e) => setNouvelleValeur({ ...nouvelleValeur, [a.id]: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") ajouterValeur(a.id);
                          }}
                        />
                      )}
                    </span>
                  </td>
                  <td data-label="Articles qui l'utilisent">{usages ? (usages.attributs[a.id] ?? 0) : "…"}</td>
                  {peutGerer && (
                    <td data-label="Actions">
                      <span className="actions-ligne">
                        <button type="button" className="lien-icone" title="Modifier" onClick={() => commencerEdition(a)}>
                          <Icone nom="modifier" />
                        </button>
                        <button
                          type="button"
                          className="lien-icone lien-icone-danger"
                          title="Supprimer"
                          onClick={() => setConfirmationSuppressionId(a.id)}
                        >
                          <Icone nom="supprimer" />
                        </button>
                      </span>
                    </td>
                  )}
                </tr>
              ),
            )}
            {attributs.length === 0 && (
              <tr>
                <td colSpan={4} className="liste-vide">
                  Aucun attribut.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {confirmationSuppressionId && (
        <ModaleConfirmation
          titre="Supprimer cet attribut ?"
          description={
            (usages?.attributs[confirmationSuppressionId] ?? 0) > 0
              ? `Attention : ${usages?.attributs[confirmationSuppressionId]} article(s) utilisent cet attribut dans leurs variantes.`
              : "Aucun article n'utilise cet attribut."
          }
          labelConfirmer="Supprimer"
          dangereux
          onAnnuler={() => setConfirmationSuppressionId(null)}
          onConfirmer={() => supprimer(confirmationSuppressionId)}
        />
      )}
    </div>
  );
}

// --- Onglet Paramètres > Dépôts ---

function OngletDepots({ session }: { session: Session }) {
  const peutGerer = !!session.permissions.gerer_produits_stock_achats;
  const [depots, setDepots] = useState<DepotResume[]>([]);
  const [nom, setNom] = useState("");
  const [adresse, setAdresse] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enEditionId, setEnEditionId] = useState<string | null>(null);
  const [nomEdition, setNomEdition] = useState("");
  const [adresseEdition, setAdresseEdition] = useState("");
  const [confirmationSuppressionId, setConfirmationSuppressionId] = useState<string | null>(null);
  const [transfert, setTransfert] = useState<{ source: { id: string; nom: string }; destinationId: string } | null>(null);
  const [enCoursTransfert, setEnCoursTransfert] = useState(false);
  const [supprimes, setSupprimes] = useState<DepotSupprimeAvecStock[]>([]);
  useEffect(() => {
    depotsSupprimesAvecStock(session.boutiqueId).then(setSupprimes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depots]);

  async function confirmerTransfert() {
    if (!transfert || !transfert.destinationId) return;
    setEnCoursTransfert(true);
    const message = await (async () => {
      try {
        await transfererToutLeStock(transfert.source.id, transfert.destinationId, session.utilisateurId);
        return null;
      } catch (e) {
        return e instanceof ErreurStock ? e.message : "Erreur inattendue.";
      }
    })();
    setEnCoursTransfert(false);
    if (message) {
      setErreur(message);
      return;
    }
    setTransfert(null);
    setErreur(null);
    rafraichir();
  }

  async function rafraichir() {
    const tous = await listerDepotsDetail(session.boutiqueId);
    setDepots(peutGerer || !session.depotId ? tous : tous.filter((d) => d.id === session.depotId));
  }
  useEffect(() => {
    rafraichir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const devise = useDevise();
  const [statsDepots, setStatsDepots] = useState<Record<string, { articles: number; valeur: number }>>({});
  const [utilisateursParDepot, setUtilisateursParDepot] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    (async () => {
      const stats: Record<string, { articles: number; valeur: number }> = {};
      for (const d of depots) {
        const lignes = await listerStock(session.boutiqueId, d.id);
        stats[d.id] = {
          articles: lignes.filter((l) => l.quantite > 0).length,
          valeur: lignes.reduce((t, l) => t + l.quantite * l.prixAchat, 0),
        };
      }
      setStatsDepots(stats);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depots]);
  useEffect(() => {
    api.comptes.listerUtilisateurs().then((r) => {
      if (!r.succes) return;
      const parDepot: Record<string, number> = {};
      for (const u of r.resultat) if (u.depot) parDepot[u.depot] = (parDepot[u.depot] ?? 0) + 1;
      setUtilisateursParDepot(parDepot);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ajouter(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (!nom.trim()) return;
    try {
      await creerDepot(session.boutiqueId, nom.trim(), adresse.trim());
      setNom("");
      setAdresse("");
      setErreur(null);
      rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
    }
  }

  function commencerEdition(d: DepotResume) {
    setEnEditionId(d.id);
    setNomEdition(d.nom);
    setAdresseEdition(d.adresse);
  }

  async function enregistrerEdition(id: string) {
    if (!nomEdition.trim()) return;
    try {
      await modifierDepot(id, { nom: nomEdition.trim(), adresse: adresseEdition.trim() });
      setEnEditionId(null);
      rafraichir();
    } catch (e) {
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
    }
  }

  async function supprimer(id: string) {
    try {
      await supprimerDepot(id);
      setConfirmationSuppressionId(null);
      rafraichir();
    } catch (e) {
      setConfirmationSuppressionId(null);
      setErreur(e instanceof ErreurStock ? e.message : "Erreur inattendue.");
    }
  }

  return (
    <div className="reglage-catalogue">
      {peutGerer && (
        <form onSubmit={ajouter} className="formulaire-inline barre-actions-fixe">
          <input placeholder="Nouveau dépôt" value={nom} onChange={(e) => setNom(e.target.value)} />
          <input placeholder="Adresse" value={adresse} onChange={(e) => setAdresse(e.target.value)} />
          <button type="submit">Ajouter</button>
        </form>
      )}
      {erreur && <div className="message-erreur">{erreur}</div>}
      {supprimes.length > 0 && peutGerer && (
        <div className="bloc-hors-ligne bloc-depots-supprimes">
          <span>
            Du stock est resté dans {supprimes.length > 1 ? "des dépôts supprimés" : "un dépôt supprimé"} :
            {supprimes.map((d) => (
              <span key={d.id} className="ligne-depot-supprime">
                <br />
                <strong>{d.nom}</strong> · {d.articles} article(s) · {formaterMontant(d.valeur)} {devise}{" "}
                <button
                  type="button"
                  onClick={() => setTransfert({ source: d, destinationId: depots[0]?.id ?? "" })}
                  disabled={depots.length === 0}
                >
                  Rapatrier…
                </button>
              </span>
            ))}
          </span>
        </div>
      )}
      <div className="zone-tableau-scroll zone-commandes-fiche">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>Dépôt</th>
              <th>Adresse</th>
              <th>Articles en stock</th>
              <th>Valeur du stock</th>
              <th>Utilisateurs</th>
              {peutGerer && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {depots.map((d) =>
              enEditionId === d.id ? (
                <tr key={d.id}>
                  <td data-label="Dépôt">
                    <input value={nomEdition} onChange={(e) => setNomEdition(e.target.value)} autoFocus />
                  </td>
                  <td data-label="Adresse">
                    <input value={adresseEdition} onChange={(e) => setAdresseEdition(e.target.value)} />
                  </td>
                  <td data-label="Articles en stock">{statsDepots[d.id]?.articles ?? 0}</td>
                  <td data-label="Valeur du stock" className="nowrap">{formaterMontant(statsDepots[d.id]?.valeur ?? 0)} {devise}</td>
                  <td data-label="Utilisateurs">{utilisateursParDepot === null ? "—" : (utilisateursParDepot[d.id] ?? 0)}</td>
                  <td data-label="Actions">
                    <span className="actions-ligne">
                      <button type="button" onClick={() => setEnEditionId(null)}>
                        Annuler
                      </button>
                      <button type="button" className="bouton-primaire" onClick={() => enregistrerEdition(d.id)}>
                        Enregistrer
                      </button>
                    </span>
                  </td>
                </tr>
              ) : (
                <tr key={d.id}>
                  <td data-label="Dépôt">{d.nom}</td>
                  <td data-label="Adresse">{d.adresse || "—"}</td>
                  <td data-label="Articles en stock">{statsDepots[d.id] ? statsDepots[d.id].articles : "…"}</td>
                  <td data-label="Valeur du stock" className="nowrap">{statsDepots[d.id] ? `${formaterMontant(statsDepots[d.id].valeur)} ${devise}` : "…"}</td>
                  <td data-label="Utilisateurs" title={utilisateursParDepot === null ? "Connexion internet nécessaire" : undefined}>
                    {utilisateursParDepot === null ? "—" : (utilisateursParDepot[d.id] ?? 0)}
                  </td>
                  {peutGerer && (
                    <td data-label="Actions">
                      <span className="actions-ligne">
                        <button type="button" className="lien-icone" title="Modifier" onClick={() => commencerEdition(d)}>
                          <Icone nom="modifier" />
                        </button>
                        {(statsDepots[d.id]?.articles ?? 0) > 0 && depots.length > 1 && (
                          <button
                            type="button"
                            className="lien-icone"
                            title="Transférer tout le stock vers un autre dépôt"
                            onClick={() => setTransfert({ source: d, destinationId: depots.find((x) => x.id !== d.id)?.id ?? "" })}
                          >
                            ⇄
                          </button>
                        )}
                        <button
                          type="button"
                          className="lien-icone lien-icone-danger"
                          title="Supprimer"
                          onClick={() => setConfirmationSuppressionId(d.id)}
                        >
                          <Icone nom="supprimer" />
                        </button>
                      </span>
                    </td>
                  )}
                </tr>
              ),
            )}
            {depots.length === 0 && (
              <tr>
                <td colSpan={6} className="liste-vide">
                  Aucun dépôt.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {transfert && (
        <ModaleConfirmation
          titre={`Transférer tout le stock de « ${transfert.source.nom} »`}
          description="Chaque article part vers le dépôt choisi (un transfert par article, visible dans Stock → Transferts)."
          labelConfirmer={enCoursTransfert ? "Transfert…" : "Tout transférer"}
          enCours={enCoursTransfert}
          onAnnuler={() => setTransfert(null)}
          onConfirmer={confirmerTransfert}
        >
          <label className="champ-formulaire">
            Vers le dépôt
            <select value={transfert.destinationId} onChange={(e) => setTransfert({ ...transfert, destinationId: e.target.value })}>
              {depots
                .filter((d) => d.id !== transfert.source.id)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
            </select>
          </label>
        </ModaleConfirmation>
      )}
      {confirmationSuppressionId && (
        <ModaleConfirmation
          titre="Supprimer ce dépôt ?"
          description={
            (statsDepots[confirmationSuppressionId]?.articles ?? 0) > 0
              ? `Ce dépôt contient encore ${statsDepots[confirmationSuppressionId].articles} article(s) : la suppression sera refusée. Utilisez d'abord ⇄ pour tout transférer.`
              : "Le dépôt est vide : il peut être supprimé."
          }
          labelConfirmer="Supprimer"
          dangereux
          onAnnuler={() => setConfirmationSuppressionId(null)}
          onConfirmer={() => supprimer(confirmationSuppressionId)}
        />
      )}
    </div>
  );
}

// --- Sous-onglets Paramètres ---

const SOUS_ONGLETS_PARAMETRES = [
  { cle: "general", label: "Général" },
  { cle: "unites", label: "Unités" },
  { cle: "attributs", label: "Attributs" },
  { cle: "depots", label: "Dépôts" },
] as const;

type SousOngletParametres = (typeof SOUS_ONGLETS_PARAMETRES)[number]["cle"];

function OngletParametresGeneraux({ session }: { session: Session }) {
  const [sousOnglet, setSousOnglet] = useState<SousOngletParametres>("general");

  return (
    <div className="modale-avec-menu">
      <nav className="menu-modale">
        {SOUS_ONGLETS_PARAMETRES.map((o) => (
          <button key={o.cle} type="button" className={sousOnglet === o.cle ? "actif" : ""} onClick={() => setSousOnglet(o.cle)}>
            <span className="icone-menu-modale">
              {o.cle === "general" ? <Icone nom="reglages" /> : o.cle === "unites" ? <Icone nom="mesure" /> : o.cle === "attributs" ? <Icone nom="palette" /> : <Icone nom="depot" />}
            </span>
            {o.label}
          </button>
        ))}
      </nav>
      <div className="modale-corps">
        {sousOnglet === "general" && <OngletParametresGeneral session={session} />}
        {sousOnglet === "unites" && <OngletUnites session={session} />}
        {sousOnglet === "attributs" && <OngletAttributs session={session} />}
        {sousOnglet === "depots" && <OngletDepots session={session} />}
      </div>
    </div>
  );
}

// --- Page principale ---
// Chaque section (Informations boutique / Utilisateurs & rôles / Paramètres)
// est un bouton-carte qui ouvre sa propre modale, même patron que
// Comptabilite.tsx et Rapports.tsx.

function ModaleProfilBoutique({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <OngletProfilBoutique session={session} onFermer={onFermer} />
      </div>
    </div>
  );
}

/**
 * Rejoue une modification d'abonnement faite hors-ligne depuis l'Espace Admin
 * (voir GererAbonnement.tsx) : par sécurité, le mot de passe admin n'est
 * jamais conservé sur le poste entre l'action hors-ligne et son envoi au
 * serveur — on le redemande donc ici, une seule fois, au retour du réseau.
 */
function BlocAbonnementEnAttente() {
  const [enAttente, setEnAttente] = useState<AbonnementEnAttente | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    setEnAttente(lireAbonnementEnAttente());
  }, []);

  if (!enAttente) return null;

  async function confirmer(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (!enAttente) return;
    setErreur(null);
    setEnCours(true);
    try {
      const reponse = await soumettreAbonnement(username, password, enAttente.boutiqueId, enAttente.boutiqueNom, enAttente.champs);
      if (reponse.statut === "synchronise") setEnAttente(null);
      else setErreur("Toujours hors-ligne : réessayez plus tard.");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={confirmer} className="reglage-catalogue">
      <p className="note-aide">
        Une modification d'abonnement faite hors-ligne (Espace Admin) attend d'être transmise au serveur. Ressaisissez
        les identifiants admin pour la confirmer.
      </p>
      {erreur && <p className="message-erreur">{erreur}</p>}
      <div className="grille-champs">
        <label>
          Nom d'utilisateur admin
          <input value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label>
          Mot de passe admin
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
      </div>
      <div className="actions-formulaire">
        <button type="submit" className="bouton-primaire" disabled={enCours}>
          {enCours ? "Envoi…" : "Confirmer"}
        </button>
      </div>
    </form>
  );
}

/**
 * "Créer une boutique" hors-ligne (voir Inscription.tsx, dans Espace Admin)
 * laisse ce marqueur : la boutique n'existe encore que sur ce poste, jamais
 * côté serveur. "Activer en ligne" ici l'enregistre pour de vrai — geste
 * séparé de la création, jamais un préalable (voir services/
 * inscriptionLocale.ts::activerEnLigne). Le mot de passe du Patron est
 * redemandé : jamais conservé en clair depuis la création.
 */
function BlocActivationBoutiqueLocale({ session }: { session: Session }) {
  const { definirSession } = useSession();
  const [enAttente, setEnAttente] = useState<BoutiqueLocaleEnAttente | null>(null);
  const [usernameAdmin, setUsernameAdmin] = useState("");
  const [passwordAdmin, setPasswordAdmin] = useState("");
  const [patronPassword, setPatronPassword] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    setEnAttente(lireBoutiqueLocaleEnAttente());
  }, []);

  if (!enAttente) return null;

  async function activer(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (!enAttente) return;
    setErreur(null);
    setEnCours(true);
    try {
      const sessionMiseAJour = await activerEnLigne(usernameAdmin, passwordAdmin, patronPassword, session);
      definirSession(sessionMiseAJour);
      setEnAttente(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={activer} className="reglage-catalogue">
      <p className="note-aide">
        Cette boutique a été créée hors-ligne : elle n'existe encore que sur ce poste. Activez-la en ligne pour
        profiter de la sauvegarde et de la synchronisation.
      </p>
      {erreur && <p className="message-erreur">{erreur}</p>}
      <div className="grille-champs">
        <label>
          Nom d'utilisateur admin
          <input value={usernameAdmin} onChange={(e) => setUsernameAdmin(e.target.value)} required />
        </label>
        <label>
          Mot de passe admin
          <input type="password" value={passwordAdmin} onChange={(e) => setPasswordAdmin(e.target.value)} required />
        </label>
        <label>
          Votre mot de passe (Patron)
          <input
            type="password"
            value={patronPassword}
            onChange={(e) => setPatronPassword(e.target.value)}
            required
          />
        </label>
      </div>
      <div className="actions-formulaire">
        <button type="submit" className="bouton-primaire" disabled={enCours}>
          {enCours ? "Activation…" : "Activer en ligne"}
        </button>
      </div>
    </form>
  );
}

function OngletSynchronisation({ session }: { session: Session }) {
  const { etat, enCours, erreur, synchroniser, verifierActivation } = useSynchro();
  const [enAttente, setEnAttente] = useState<{ table: string; nombre: number }[] | null>(null);
  useEffect(() => {
    compterEnAttente().then(setEnAttente);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.boutiqueId, etat?.derniereSynchro]);
  const totalEnAttente = (enAttente ?? []).reduce((t, l) => t + l.nombre, 0);
  const joursDepuis = etat?.derniereSynchro
    ? Math.floor((Date.now() - new Date(etat.derniereSynchro).getTime()) / 86_400_000)
    : null;
  const libelleDerniereSynchro =
    joursDepuis === null ? "Jamais" : joursDepuis === 0 ? "Aujourd'hui" : joursDepuis === 1 ? "Hier" : `Il y a ${joursDepuis} jours`;

  if (!session.synchroAutorisee) {
    return (
      <div className="reglage-catalogue">
        <BlocActivationBoutiqueLocale session={session} />
        <BlocAbonnementEnAttente />
        <p className="note-aide">
          L'envoi des données en ligne n'est pas activé pour votre boutique. C'est l'option « En ligne » (comprise dans
          la formule Pro) : demandez-la à votre administrateur, qui l'activera.
        </p>
        <div className="actions-formulaire">
          <button type="button" className="bouton-primaire" onClick={verifierActivation} disabled={enCours}>
            {enCours ? "Vérification…" : "Vérifier l'activation"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="reglage-catalogue reglage-synchro">
      <BlocAbonnementEnAttente />
      <div className="tuiles-fiche">
        <div className={`tuile-fiche${etat?.enLigne ? "" : " tuile-fiche--alerte"}`}>
          <span className="sous-info">État</span>
          <strong className={etat?.enLigne ? "montant-entree" : "texte-erreur"}>
            <span className={`point ${etat?.enLigne ? "point-en-ligne" : "point-hors-ligne"}`} /> {etat?.enLigne ? "En ligne" : "Hors ligne"}
          </strong>
        </div>
        <div className={`tuile-fiche${joursDepuis !== null && joursDepuis > 7 ? " tuile-fiche--alerte" : ""}`}>
          <span className="sous-info">Dernière synchro</span>
          <strong>{libelleDerniereSynchro}</strong>
          <span className="sous-info">{formaterDateSynchro(etat?.derniereSynchro ?? null)}</span>
        </div>
        <div className={`tuile-fiche${totalEnAttente > 0 ? " tuile-fiche--attention" : ""}`}>
          <span className="sous-info">Changements à envoyer</span>
          <strong>{enAttente === null ? "…" : totalEnAttente}</strong>
        </div>
      </div>
      {erreur && <p className="message-erreur">{erreur}</p>}
      <div className="barre-actions">
        <span className="sous-info">
          {totalEnAttente > 0
            ? "Ces changements ne sont enregistrés que sur cet appareil tant qu'ils n'ont pas été envoyés."
            : "Tout est sauvegardé en ligne."}
        </span>
        <span className="actions-ligne">
          <button
            type="button"
            className="bouton-primaire"
            onClick={async () => {
              await synchroniser();
              setEnAttente(await compterEnAttente());
            }}
            disabled={enCours}
          >
            {enCours ? "Synchronisation…" : "⟳ Synchroniser maintenant"}
          </button>
        </span>
      </div>
      <div className="zone-tableau-scroll zone-commandes-fiche">
        <table className="tableau-catalogue carte-mobile">
          <thead>
            <tr>
              <th>Type de données</th>
              <th>Changements en attente</th>
            </tr>
          </thead>
          <tbody>
            {(enAttente ?? []).map((l) => (
              <tr key={l.table}>
                <td data-label="Type de données">{LIBELLES_TABLES_SYNCHRO[l.table] ?? l.table}</td>
                <td data-label="Changements en attente">{l.nombre}</td>
              </tr>
            ))}
            {enAttente !== null && enAttente.length === 0 && (
              <tr>
                <td colSpan={2} className="liste-vide">
                  Aucun changement en attente
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ModaleSynchronisation({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Synchronisation" onFermer={onFermer} />
        <div className="modale-corps">
          <OngletSynchronisation session={session} />
        </div>
      </div>
    </div>
  );
}

function ModaleUtilisateursRoles({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Utilisateurs & rôles" onFermer={onFermer} />
        <OngletUtilisateursRoles session={session} />
      </div>
    </div>
  );
}

function ModaleParametres({ session, onFermer }: { session: Session; onFermer: () => void }) {
  return (
    <div className="fond-modale" onClick={onFermer}>
      <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
        <EnteteModale titre="Paramètres" onFermer={onFermer} />
        <OngletParametresGeneraux session={session} />
      </div>
    </div>
  );
}

export default function Reglages({ session }: { session: Session }) {
  const [sectionOuverte, setSectionOuverte] = useState<Section | null>(null);
  // Carte « Mises à jour » : l'appli installée (bureau, Android) ; le site web se met à jour tout seul.
  const appliInstallee = estAppliMobile;
  const voitMisesAJour = useVoitMisesAJour(session);
  const miseAJour = useMiseAJour(appliInstallee && voitMisesAJour);
  // Carte « 📱 Appli mobile » : grisée tant que l'administrateur ne l'a pas activée pour la boutique.
  const [appliMobileAutorisee, setAppliMobileAutorisee] = useState(false);
  // Réseau de la boutique : option activée par l'administrateur ; tant qu'elle ne l'est pas,
  // sa carte est grisée (comme au bureau). Dans un navigateur, impossible de joindre un
  // appareil du réseau local : seulement dans l'appli mobile et sur ordinateur.
  const [reseauAutorise, setReseauAutorise] = useState<boolean | null>(null);
  const [demandeReseau, setDemandeReseau] = useState<string | null>(null);
  const [sauvegardeConfiguree, setSauvegardeConfiguree] = useState<boolean | null>(null);

  useEffect(() => {
    if (sectionOuverte) return;
    obtenirBoutique(session.boutiqueId).then((b) => setAppliMobileAutorisee(Boolean(b?.appliMobileAutorisee)));
    apiReseau.reseau
      .etat()
      .then((r) => setReseauAutorise(r.reseauAutorise))
      .catch(() => setReseauAutorise(false));
    etatSauvegarde()
      .then((e) => setSauvegardeConfiguree(e.configuree))
      .catch(() => setSauvegardeConfiguree(false));
  }, [sectionOuverte, session.boutiqueId]);

  async function demanderActivationReseau() {
    setDemandeReseau("Envoi…");
    const r = await apiReseau.comptes.demanderActivationReseau(session, "");
    setDemandeReseau(
      r.succes
        ? r.resultat.demande_en_attente
          ? "Demande envoyée : en attente de votre administrateur."
          : "Activé."
        : "Pas d'internet : prévenez votre administrateur.",
    );
    if (r.succes && r.resultat.reseau_autorise) setReseauAutorise(true);
  }

  /** null : carte normale ; sinon la raison pour laquelle elle est grisée. */
  function raisonDesactivee(cle: Section): string | null {
    if (cle === "reseau" && !estAppliMobile) return "Dans l'appli mobile et sur ordinateur";
    if (cle === "reseau" && reseauAutorise === false) return "Option payante (comprise dans Pro)";
    if (cle === "sauvegarde" && !estAppliMobile) return "Dans l'appli mobile et sur ordinateur";
    if (cle === "sauvegarde" && sauvegardeConfiguree === false) return "Non paramétrée par votre administrateur";
    if (cle === "appli" && !appliMobileAutorisee) return "Option payante (comprise dans Pro)";
    return null;
  }

  return (
    <div className="page-produits page-accueil">
      {CERCLES_FOND.map((c, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="cercle-fond"
          style={
            {
              width: c.taille,
              height: c.taille,
              background: c.couleur,
              animationDuration: `${c.duree}s`,
              animationDelay: `${c.delai}s`,
              "--depart-x": c.depart[0],
              "--depart-y": c.depart[1],
              "--arrivee-x": c.arrivee[0],
              "--arrivee-y": c.arrivee[1],
            } as CSSProperties
          }
        />
      ))}
      <div className="grille-documents-comptables">
        {SECTIONS.filter((s) => s.cle !== "reinitialisation" || session.role === "Patron")
          .filter((s) => s.cle !== "misesajour" || (appliInstallee && voitMisesAJour))
          .filter(
            (s) =>
              s.cle !== "abonnement" ||
              !!session.permissions.gerer_utilisateurs_reglages ||
              !!session.permissions.gerer_tresorerie,
          )
          .map((s) => {
          const raison = raisonDesactivee(s.cle);
          if (raison) {
            return (
              <div key={s.cle} className="carte-document-comptable carte-document-desactivee" title={raison} aria-disabled="true">
                <span className="icone-document-comptable"><Icone nom={s.icone} /></span>
                {s.label}
                <span className="mention-carte-desactivee">{raison}</span>
                {s.cle === "reseau" &&
                  estAppliMobile &&
                  session.permissions.gerer_utilisateurs_reglages &&
                  (demandeReseau ? (
                    <span className="mention-carte-desactivee">{demandeReseau}</span>
                  ) : (
                    <button type="button" className="lien" onClick={demanderActivationReseau}>
                      <Icone nom="envoyer" /> Demander l'activation
                    </button>
                  ))}
              </div>
            );
          }
          return (
            <button key={s.cle} type="button" className="carte-document-comptable" onClick={() => setSectionOuverte(s.cle)}>
              <span className="icone-document-comptable"><Icone nom={s.icone} /></span>
              {s.label}
              {s.cle === "misesajour" && miseAJour.info?.disponible && (
                <span className="pastille-nouvelle-version">Version {miseAJour.info.derniere?.numero} disponible</span>
              )}
            </button>
          );
        })}
      </div>
      {sectionOuverte === "profil" && (
        <ModaleProfilBoutique session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "abonnement" && <ModaleAbonnement session={session} onFermer={() => setSectionOuverte(null)} />}
      {sectionOuverte === "misesajour" && <ModaleMisesAJour session={session} onFermer={() => setSectionOuverte(null)} />}
      {sectionOuverte === "utilisateurs" && (
        <ModaleUtilisateursRoles session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "parametres" && (
        <ModaleParametres session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "synchronisation" && (
        <ModaleSynchronisation session={session} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "appli" && appliMobileAutorisee && (
        <ModaleAppliMobile nomBoutique={session.boutiqueNom} onFermer={() => setSectionOuverte(null)} />
      )}
      {sectionOuverte === "reseau" && <ModaleReseauBoutique session={session} onFermer={() => setSectionOuverte(null)} />}
      {sectionOuverte === "sauvegarde" && <ModaleEtatSauvegarde onFermer={() => setSectionOuverte(null)} />}
      {sectionOuverte === "reinitialisation" && session.role === "Patron" && (
        <ModaleReinitialisation session={session} onFermer={() => setSectionOuverte(null)} />
      )}
    </div>
  );
}
