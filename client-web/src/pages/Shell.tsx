import { useEffect, useState } from "react";

import type { Session } from "../api";
import { useLogoBoutique } from "../contexts/LogoContext";
import { useNomBoutique } from "../contexts/NomBoutiqueContext";
import { listerFournisseurs } from "../services/achats";
import { enregistrerReleveDormants, type Periode } from "../services/rapports";
import {
  compterNotificationsNonLues,
  genererAlertesAbonnement,
  genererAlertesDestockage,
  genererAlertesDoublons,
} from "../services/notifications";
import { attribuerReferencesManquantes } from "../services/produits";
import type { LigneAchatInitiale } from "../services/stock";
import Accueil from "./Accueil";
import Achats from "./Achats";
import Caisse from "./Caisse";
import Clients, { type SectionClients } from "./Clients";
import PageComptes from "../components/PageComptes";
import Comptabilite from "./Comptabilite";
import Depense from "./Depense";
import Messages from "./Messages";
import Notifications from "./Notifications";
import Produits from "./Produits";
import Rapports, { type DocumentRapport } from "./Rapports";
import Reglages from "./Reglages";
import Stock from "./Stock";
import TableauDeBord from "./TableauDeBord";
import Tresorerie from "./Tresorerie";
import Ventes from "./Ventes";
import { fabricationPropreActive } from "../services/stock";
import { zoneAccessible } from "../lib/acces";
import BandeauAbonnement from "../components/BandeauAbonnement";
import { BandeauNouvelleVersion } from "../components/MisesAJour";
import { BandeauReinitialisation } from "../components/Reinitialisation";
import { BandeauSauvegarde, ModaleEtatSauvegarde } from "../components/EtatSauvegarde";
import IndicateurSynchro from "../components/IndicateurSynchro";
import ModaleAbonnement from "../components/ModaleAbonnement";
import logoNafaBoutik from "../assets/logo-nafa-boutik.svg";
import Icone from "../components/Icone";

const ZONES = [
  { cle: "tableauDeBord", label: "Tableau de bord", icone: "tableauDeBord" },
  { cle: "caisse", label: "Caisse / Vente", icone: "caisse" },
  { cle: "produits", label: "Articles", icone: "articles" },
  { cle: "stock", label: "Stock", icone: "stock" },
  { cle: "ventes", label: "Historique", icone: "historique" },
  { cle: "achats", label: "Achats & fournisseurs", icone: "achats" },
  { cle: "clients", label: "Clients & crédit", icone: "clients" },
  { cle: "comptes", label: "Comptes", icone: "comptes" },
  { cle: "tresorerie", label: "Trésorerie", icone: "tresorerie" },
  { cle: "depense", label: "Dépenses", icone: "depenses" },
  { cle: "rapports", label: "Rapports", icone: "rapports" },
  { cle: "comptabilite", label: "Comptabilité", icone: "comptabilite" },
  { cle: "notifications", label: "Notifications", icone: "notifications" },
  { cle: "messages", label: "Messages", icone: "messages" },
  { cle: "reglages", label: "Informations boutique", icone: "boutique" },
] as const;

export type Zone = (typeof ZONES)[number]["cle"] | "accueil";

const ZONES_CONNUES = new Set<string>(["accueil", ...ZONES.map((z) => z.cle)]);

/**
 * La page affichée est inscrite dans l'adresse (« #/stock ») : actualiser la page
 * (F5) recharge la même page au lieu de revenir à l'Accueil, et les boutons
 * Précédent / Suivant du navigateur passent d'une page à l'autre.
 */
function zoneDepuisAdresse(): Zone {
  const cle = decodeURIComponent(window.location.hash.replace(/^#\/?/, ""));
  return ZONES_CONNUES.has(cle) ? (cle as Zone) : "accueil";
}

export default function Shell({
  session,
  onDeconnexion,
  onVerrouiller,
}: {
  session: Session;
  onDeconnexion: () => void;
  onVerrouiller: () => void;
}) {
  const logo = useLogoBoutique();
  const [sauvegardeOuverte, setSauvegardeOuverte] = useState(false);
  const nomBoutique = useNomBoutique();
  const [zone, setZone] = useState<Zone>(zoneDepuisAdresse);
  // Page changée → nouvelle entrée d'historique (seulement si l'adresse diffère déjà).
  useEffect(() => {
    if (zoneDepuisAdresse() === zone) return;
    const { pathname, search } = window.location;
    window.history.pushState(null, "", zone === "accueil" ? `${pathname}${search}` : `${pathname}${search}#/${zone}`);
  }, [zone]);
  // Précédent / Suivant du navigateur, ou adresse modifiée à la main.
  useEffect(() => {
    const surNavigation = () => setZone(zoneDepuisAdresse());
    window.addEventListener("popstate", surNavigation);
    window.addEventListener("hashchange", surNavigation);
    return () => {
      window.removeEventListener("popstate", surNavigation);
      window.removeEventListener("hashchange", surNavigation);
    };
  }, []);
  const [abonnementOuvert, setAbonnementOuvert] = useState(false);
  const [barreReduite, setBarreReduite] = useState(() => localStorage.getItem("gs_barre_laterale_reduite") === "1");
  const zonesAccessibles = ZONES.filter((z) => zoneAccessible(z.cle, session.permissions));
  // Page interdite (lien d'une notification, d'un raccourci…) : message au lieu de la page.
  const zoneAffichee = zoneAccessible(zone, session.permissions) ? zone : "interdite";

  // État de navigation croisée (ex. "voir les ruptures dans le Stock" depuis
  // le Tableau de bord ou une notification) : porté de Shell.tsx Electron,
  // mêmes cibles que le bureau.
  const [filtreRuptureInitial, setFiltreRuptureInitial] = useState(false);
  const [lignesEntreeInitiales, setLignesEntreeInitiales] = useState<LigneAchatInitiale[]>([]);
  const [ouvrirNouvelleCommande, setOuvrirNouvelleCommande] = useState(false);
  const [lignesAchatInitiales, setLignesAchatInitiales] = useState<LigneAchatInitiale[]>([]);
  const [ongletRapportsInitial, setOngletRapportsInitial] = useState<DocumentRapport | undefined>(undefined);
  const [periodeRapportsInitiale, setPeriodeRapportsInitiale] = useState<Periode | undefined>(undefined);
  const [sectionClientsInitiale, setSectionClientsInitiale] = useState<SectionClients | undefined>(undefined);
  const [notificationsNonLues, setNotificationsNonLues] = useState(0);

  async function rafraichirNonLues() {
    setNotificationsNonLues(await compterNotificationsNonLues(session.boutiqueId, session.depotId ?? undefined));
  }

  /**
   * Bouton "Commander" sur une/des ligne(s) en rupture (Stock) : une boutique
   * sans fournisseur fabrique elle-même ses produits — pas de commande
   * possible, on l'emmène directement enregistrer une entrée de stock à la
   * place. Porté de Shell.tsx Electron ; la boutique avec fournisseur rouvre
   * Achats sur l'aperçu de commandes groupées, pré-rempli avec les lignes
   * choisies (voir ApercuCommandesGroupees dans Achats.tsx).
   */
  async function commanderProduit(lignes: LigneAchatInitiale[]) {
    // Entrée de production seulement si la boutique fabrique (réglage
    // "fabrication propre", voir hooks/useFabricationPropre.ts) et n'a aucun
    // fournisseur ; sinon commande fournisseur.
    const [fournisseurs, fabricationPropre] = await Promise.all([
      listerFournisseurs(session.boutiqueId),
      fabricationPropreActive(session.boutiqueId),
    ]);
    if (fabricationPropre && fournisseurs.length === 0) {
      setZone("stock");
      setLignesEntreeInitiales(lignes);
    } else {
      setZone("achats");
      setOuvrirNouvelleCommande(true);
      setLignesAchatInitiales(lignes);
    }
  }

  useEffect(() => {
    rafraichirNonLues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zone]);

  // Photo du jour des produits dormants (historique de l'argent qui dort,
  // Stock → Historique) : une fois par jour, sans rien bloquer si ça échoue.
  useEffect(() => {
    // Le relevé d'abord : l'alerte hebdomadaire des produits dormants s'appuie sur le même calcul.
    enregistrerReleveDormants(session.boutiqueId)
      .then(() => genererAlertesDestockage(session.boutiqueId))
      .catch(() => {});
  }, [session.boutiqueId]);
  // Après chaque rafraîchissement de la session : l'échéance vient peut-être d'arriver du serveur.
  useEffect(() => {
    genererAlertesAbonnement(session.boutiqueId).catch(() => {});
    // Articles en double déjà présents (anciens, venus d'un autre poste, réinstallation).
    genererAlertesDoublons(session.boutiqueId).catch(() => {});
    // Anciens articles créés avant la référence automatique.
    attribuerReferencesManquantes(session.boutiqueId).catch(() => {});
  }, [session]);

  function naviguer(cible: string) {
    if (cible === "abonnement") {
      setAbonnementOuvert(true);
    } else if (cible === "achats:nouveau") {
      setZone("achats");
      setOuvrirNouvelleCommande(true);
    } else if (cible === "rapports:topClients") {
      setZone("rapports");
      setOngletRapportsInitial("topClients");
      setPeriodeRapportsInitiale("tout");
    } else if (cible === "rapports:dormants" || cible === "rapports:destockages") {
      setZone("rapports");
      setOngletRapportsInitial(cible === "rapports:dormants" ? "dormants" : "destockages");
    } else if (cible === "rapports:tout") {
      setZone("rapports");
      setPeriodeRapportsInitiale("tout");
    } else if (cible === "clients:credits") {
      setZone("clients");
      setSectionClientsInitiale("credits");
    } else if (cible === "clients:commandes") {
      setZone("clients");
      setSectionClientsInitiale("commandes");
    } else if (cible === "stock:rupture") {
      setZone("stock");
      setFiltreRuptureInitial(true);
    } else {
      setZone(cible as Zone);
    }
  }

  useEffect(() => {
    // Une intention de sous-état ne doit servir qu'une fois : si l'utilisateur
    // quitte la zone concernée, on l'oublie pour ne pas la rouvrir plus tard
    // via la navigation normale (clic direct dans la barre latérale).
    if (zone !== "stock") {
      setFiltreRuptureInitial(false);
      // Voir la remarque équivalente côté Electron : ne pas vider avant que
      // Stock ait eu l'occasion de capturer ces lignes dans son propre état.
      setLignesEntreeInitiales([]);
    }
    if (zone !== "achats") {
      setOuvrirNouvelleCommande(false);
      // lignesAchatInitiales doit rester présent jusqu'au rendu où Achats le
      // capture dans son propre état local — même remarque que
      // lignesEntreeInitiales/Stock ci-dessus.
      setLignesAchatInitiales([]);
    }
    if (zone !== "rapports") {
      setOngletRapportsInitial(undefined);
      setPeriodeRapportsInitiale(undefined);
    }
    if (zone !== "clients") setSectionClientsInitiale(undefined);
  }, [zone]);

  function basculerBarreLaterale() {
    setBarreReduite((valeur) => {
      const nouvelleValeur = !valeur;
      localStorage.setItem("gs_barre_laterale_reduite", nouvelleValeur ? "1" : "0");
      return nouvelleValeur;
    });
  }

  return (
    <div className="shell">
      {zone !== "accueil" && (
      <aside className={`barre-laterale ${barreReduite ? "reduite" : ""}`}>
        <div className="logo">
          <button type="button" className="bouton-logo-accueil" onClick={() => setZone("accueil")} title="Accueil">
            {logo ? (
              <img src={logo} alt="" className="logo-boutique-entete" />
            ) : (
              <img src={logoNafaBoutik} alt="Nafa Boutik" className="logo-boutique-entete logo-nafa-defaut" />
            )}
            <span className="texte-logo">Nafa Boutik</span>
          </button>
          <button
            type="button"
            className="bouton-reduire-barre"
            onClick={basculerBarreLaterale}
            title={barreReduite ? "Ouvrir le menu" : "Réduire le menu"}
          >
            {barreReduite ? "»" : "«"}
          </button>
        </div>
        <nav>
          {/* Affichage mobile : le logo (retour à l'Accueil) est masqué, la barre du bas le remplace. */}
          <button type="button" className="item-nav item-nav-accueil-mobile" onClick={() => setZone("accueil")}>
            <span className="item-nav-libelle">
              <span className="icone-nav"><Icone nom="accueil" /></span>
              <span className="texte-nav">Accueil</span>
            </span>
          </button>
          {zonesAccessibles.map((z) => (
            <button
              key={z.cle}
              className={`item-nav ${zone === z.cle ? "actif" : ""}`}
              onClick={() => setZone(z.cle)}
              title={barreReduite ? z.label : undefined}
            >
              <span className="item-nav-libelle">
                {z.cle === "notifications" ? (
                  <span className={`cloche ${notificationsNonLues > 0 ? "cloche-agitee" : ""}`}>
                    <Icone nom="notifications" />
                    {notificationsNonLues > 0 && <span className="badge-cloche">{notificationsNonLues}</span>}
                  </span>
                ) : (
                  <span className="icone-nav">
                    <Icone nom={z.icone} />
                  </span>
                )}
                <span className="texte-nav">{z.label}</span>
              </span>
            </button>
          ))}
        </nav>
      </aside>
      )}
      <div className="contenu-principal">
        <header className="entete">
          <div>
            <strong>{nomBoutique}</strong>
            <span className="sous-info">
              {" "}
              · {session.username} <span className="badge-role-entete">{session.role}</span>
            </span>
          </div>
          <div className="entete-droite">
            <IndicateurSynchro session={session} />
            <button
              type="button"
              className="lien-deconnexion lien-deconnexion-entete bouton-verrouiller-entete"
              onClick={onVerrouiller}
              title="Verrouiller la session"
            >
              <span className="icone-deconnexion"><Icone nom="verrou" /></span>
              <span className="texte-deconnexion">Verrouiller</span>
            </button>
            <button
              className="lien-deconnexion lien-deconnexion-entete"
              onClick={onDeconnexion}
              title="Déconnexion"
              aria-label="Déconnexion"
            >
              <span className="icone-deconnexion"><Icone nom="deconnexion" /></span>
              <span className="texte-deconnexion">Déconnexion</span>
            </button>
          </div>
        </header>
        <main className="zone-contenu">
          <BandeauAbonnement session={session} onVoirAbonnement={() => setAbonnementOuvert(true)} />
          <BandeauNouvelleVersion session={session} />
          <BandeauSauvegarde session={session} onVoir={() => setSauvegardeOuverte(true)} />
          <BandeauReinitialisation session={session} />
          {sauvegardeOuverte && <ModaleEtatSauvegarde onFermer={() => setSauvegardeOuverte(false)} />}
          {abonnementOuvert && <ModaleAbonnement session={session} onFermer={() => setAbonnementOuvert(false)} />}
          {zoneAffichee === "interdite" && (
            <div className="detail-produit acces-reserve">
              <h4>
                <Icone nom="verrou" /> Accès réservé
              </h4>
              <p className="note-aide">Votre rôle ne donne pas accès à cette partie. Demandez au responsable de la boutique.</p>
            </div>
          )}
          {zoneAffichee === "accueil" && (
            <Accueil session={session} raccourcis={zonesAccessibles} onNaviguer={naviguer} />
          )}
          {zoneAffichee === "tableauDeBord" && <TableauDeBord session={session} onNaviguer={naviguer} />}
          {zoneAffichee === "caisse" && <Caisse session={session} />}
          {zoneAffichee === "ventes" && <Ventes session={session} />}
          {zoneAffichee === "produits" && <Produits session={session} />}
          {zoneAffichee === "clients" && <Clients session={session} sectionInitiale={sectionClientsInitiale} />}
          {zoneAffichee === "achats" && (
            <Achats
              session={session}
              ouvrirNouvelleCommande={ouvrirNouvelleCommande}
              lignesAchatInitiales={lignesAchatInitiales}
              onOuvertureConsommee={() => setOuvrirNouvelleCommande(false)}
            />
          )}
          {zoneAffichee === "comptes" && <PageComptes session={session} />}
          {zoneAffichee === "tresorerie" && <Tresorerie session={session} />}
          {zoneAffichee === "depense" && <Depense session={session} />}
          {zoneAffichee === "rapports" && (
            <Rapports
              session={session}
              ongletInitial={ongletRapportsInitial}
              periodeInitiale={periodeRapportsInitiale}
            />
          )}
          {zoneAffichee === "comptabilite" && <Comptabilite session={session} />}
          {zoneAffichee === "stock" && (
            <Stock
              session={session}
              filtreRuptureInitial={filtreRuptureInitial}
              lignesEntreeInitiales={lignesEntreeInitiales}
              onCommander={commanderProduit}
            />
          )}
          {zoneAffichee === "notifications" && (
            <Notifications
              session={session}
              onNaviguer={naviguer}
              onLues={rafraichirNonLues}
              onCommander={commanderProduit}
            />
          )}
          {zoneAffichee === "messages" && <Messages session={session} onNaviguer={naviguer} />}
          {zoneAffichee === "reglages" && <Reglages session={session} />}
        </main>
      </div>
    </div>
  );
}
