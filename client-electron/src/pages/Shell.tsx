import { useEffect, useState } from "react";

import { api } from "../api/client";
import type { LigneAchatInitiale, Session } from "../api/client";
import { useLogoBoutique } from "../contexts/LogoContext";
import { useNomBoutique } from "../contexts/NomBoutiqueContext";
import Accueil from "./Accueil";
import Achats from "./Achats";
import Caisse from "./Caisse";
import Clients from "./Clients";
import type { OngletClients } from "./Clients";
import Comptabilite from "./Comptabilite";
import PageComptes from "../components/PageComptes";
import Depense from "./Depense";
import Produits from "./Produits";
import Messages from "./Messages";
import Notifications from "./Notifications";
import Rapports from "./Rapports";
import type { OngletRapports } from "./Rapports";
import type { Periode, StatutCredit } from "../api/client";
import Reglages from "./Reglages";
import Stock from "./Stock";
import TableauDeBord from "./TableauDeBord";
import Tresorerie from "./Tresorerie";
import Ventes from "./Ventes";
import { CLE_PARAMETRE_FABRICATION_PROPRE } from "../hooks/useFabricationPropre";
import { zoneAccessible } from "../lib/acces";
import BandeauAbonnement from "../components/BandeauAbonnement";
import { BandeauNouvelleVersion } from "../components/MisesAJour";
import { BandeauReinitialisation } from "../components/Reinitialisation";
import IndicateurSynchro from "../components/IndicateurSynchro";
import { BandeauSauvegarde, ModaleEtatSauvegarde } from "../components/EtatSauvegarde";
import ModaleAbonnement from "../components/ModaleAbonnement";
import logoNafaBoutik from "../assets/logo-nafa-boutik.svg";
import Icone from "../components/Icone";

const ZONES = [
  { cle: "tableauDeBord", label: "Tableau de bord", icone: "tableauDeBord", disponible: true },
  { cle: "caisse", label: "Caisse / Vente", icone: "caisse", disponible: true },
  { cle: "produits", label: "Articles", icone: "articles", disponible: true },
  { cle: "stock", label: "Stock", icone: "stock", disponible: true },
  { cle: "ventes", label: "Historique", icone: "historique", disponible: true },
  { cle: "achats", label: "Achats & fournisseurs", icone: "achats", disponible: true },
  { cle: "clients", label: "Clients & crédit", icone: "clients", disponible: true },
  { cle: "comptes", label: "Comptes", icone: "comptes", disponible: true },
  { cle: "tresorerie", label: "Trésorerie", icone: "tresorerie", disponible: true },
  { cle: "depense", label: "Dépenses", icone: "depenses", disponible: true },
  { cle: "rapports", label: "Rapports", icone: "rapports", disponible: true },
  { cle: "comptabilite", label: "Comptabilité", icone: "comptabilite", disponible: true },
  { cle: "notifications", label: "Notifications", icone: "notifications", disponible: true },
  { cle: "messages", label: "Messages", icone: "messages", disponible: true },
  { cle: "reglages", label: "Informations boutique", icone: "boutique", disponible: true },
] as const;

export type Zone = (typeof ZONES)[number]["cle"] | "accueil";

const TITRES_PAGE: Record<Zone, string> = {
  accueil: "Accueil",
  tableauDeBord: "Tableau de bord",
  caisse: "Caisse",
  produits: "Articles",
  stock: "Stock",
  ventes: "Historique",
  achats: "Achats & fournisseurs",
  clients: "Clients & crédit",
  comptes: "Comptes",
  tresorerie: "Trésorerie",
  depense: "Dépenses",
  rapports: "Rapports",
  comptabilite: "Comptabilité",
  notifications: "Notifications",
  messages: "Messages",
  reglages: "Informations boutique",
};

export default function Shell({
  session,
  onDeconnexion,
  onSessionMiseAJour,
  onVerrouiller,
}: {
  session: Session;
  onDeconnexion: () => void;
  onSessionMiseAJour: (session: Session) => void;
  onVerrouiller: () => void;
}) {
  const [zone, setZone] = useState<Zone>("accueil");
  const [abonnementOuvert, setAbonnementOuvert] = useState(false);
  const [sauvegardeOuverte, setSauvegardeOuverte] = useState(false);
  const zonesAccessibles = ZONES.filter((z) => zoneAccessible(z.cle, session.permissions));
  // Page interdite (lien d'une notification, d'un raccourci…) : message au lieu de la page.
  const zoneAffichee = zoneAccessible(zone, session.permissions) ? zone : "interdite";
  const [barreReduite, setBarreReduite] = useState(
    () => localStorage.getItem("gs_barre_laterale_reduite") === "1",
  );
  const [version, setVersion] = useState("");

  useEffect(() => {
    api.systeme.version().then(setVersion);
  }, []);
  // Photo du jour des produits dormants (historique de l'argent qui dort,
  // Stock → Historique) : une fois par jour, sans rien bloquer si ça échoue.
  useEffect(() => {
    // Le relevé d'abord : l'alerte hebdomadaire des produits dormants s'appuie sur le même calcul.
    api.rapports
      .enregistrerReleveDormants(session.boutiqueId)
      .then(() => api.notifications.genererAlertesDestockage(session.boutiqueId))
      .catch(() => {});
  }, [session.boutiqueId]);
  // Après chaque rafraîchissement de la session : l'échéance vient peut-être d'arriver du serveur.
  useEffect(() => {
    api.notifications.genererAlertesAbonnement(session.boutiqueId).catch(() => {});
    // Articles en double déjà présents (anciens, venus d'un autre poste, réinstallation).
    api.notifications.genererAlertesDoublons(session.boutiqueId).catch(() => {});
    // Anciens articles créés avant la référence automatique.
    api.produits.attribuerReferencesManquantes(session.boutiqueId).catch(() => {});
  }, [session]);
  const [notificationsNonLues, setNotificationsNonLues] = useState(0);
  const [ouvrirNouvelleCommande, setOuvrirNouvelleCommande] = useState(false);
  const [ongletRapportsInitial, setOngletRapportsInitial] = useState<OngletRapports | undefined>(undefined);
  const [periodeRapportsInitiale, setPeriodeRapportsInitiale] = useState<Periode | undefined>(undefined);
  const [ongletClientsInitial, setOngletClientsInitial] = useState<OngletClients | undefined>(undefined);
  const [statutCreditsInitial, setStatutCreditsInitial] = useState<StatutCredit | "" | undefined>(undefined);
  const [filtreRuptureInitial, setFiltreRuptureInitial] = useState(false);
  const [lignesAchatInitiales, setLignesAchatInitiales] = useState<LigneAchatInitiale[]>([]);
  const [lignesEntreeInitiales, setLignesEntreeInitiales] = useState<LigneAchatInitiale[]>([]);
  const logo = useLogoBoutique();
  const nomBoutique = useNomBoutique();

  /**
   * Bouton "Commander" sur une/des ligne(s) en rupture (Stock ou détail d'une
   * notification) : une boutique qui fabrique ses produits (réglage
   * "fabrication propre", voir hooks/useFabricationPropre.ts) et n'a aucun
   * fournisseur est emmenée directement enregistrer une entrée de production.
   * Toutes les autres passent par une commande fournisseur.
   */
  async function commanderProduit(lignes: LigneAchatInitiale[]) {
    const [fournisseurs, parametres] = await Promise.all([
      api.fournisseurs.lister(session.boutiqueId),
      api.reglages.listerParametres(session.boutiqueId),
    ]);
    const fabricationPropre = parametres.some((p) => p.cle === CLE_PARAMETRE_FABRICATION_PROPRE && p.valeur === "1");
    if (fabricationPropre && fournisseurs.length === 0) {
      setZone("stock");
      setLignesEntreeInitiales(lignes);
    } else {
      setZone("achats");
      setOuvrirNouvelleCommande(true);
      setLignesAchatInitiales(lignes);
    }
  }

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
      setOngletClientsInitial("credits");
      setStatutCreditsInitial("en_cours");
    } else if (cible === "clients:commandes") {
      setZone("clients");
      setOngletClientsInitial("commandes");
    } else if (cible === "stock:rupture") {
      setZone("stock");
      setFiltreRuptureInitial(true);
    } else {
      setZone(cible as Zone);
    }
  }

  async function rafraichirNonLues() {
    setNotificationsNonLues(
      await api.notifications.compterNonLues(session.boutiqueId, session.depotId ?? undefined),
    );
  }

  // Clic sur le popup système d'alerte de rupture : amène direct sur la page Notifications.
  useEffect(() => api.systeme.onNaviguerNotifications(() => setZone("notifications")), []);

  useEffect(() => {
    rafraichirNonLues();
    // Une intention de sous-onglet ne doit servir qu'une fois : si l'utilisateur quitte
    // la zone concernée, on l'oublie pour ne pas rouvrir le même sous-onglet plus tard
    // via la navigation normale (clic direct dans la barre latérale).
    if (zone !== "rapports") {
      setOngletRapportsInitial(undefined);
      setPeriodeRapportsInitiale(undefined);
    }
    if (zone !== "clients") {
      setOngletClientsInitial(undefined);
      setStatutCreditsInitial(undefined);
    }
    if (zone !== "stock") {
      setFiltreRuptureInitial(false);
      // lignesEntreeInitiales doit rester présent jusqu'au rendu où Stock le
      // capture dans son propre état local (pas avant) : le vider plus tôt
      // ferait grouper les mises à jour par React et viderait l'écran avant
      // même qu'il apparaisse (voir la même remarque pour lignesAchatInitiales).
      setLignesEntreeInitiales([]);
    }
    if (zone !== "achats") setLignesAchatInitiales([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
            <span className="texte-logo">
              Nafa Boutik
              {version && <span className="version-app">v{version.replace(/\.0$/, "")}</span>}
            </span>
          </button>
          <button
            className="bouton-reduire-barre"
            onClick={basculerBarreLaterale}
            title={barreReduite ? "Ouvrir le menu" : "Réduire le menu"}
          >
            {barreReduite ? "»" : "«"}
          </button>
        </div>
        <nav>
          {zonesAccessibles.map((z) => (
            <button
              key={z.cle}
              className={`item-nav ${zone === z.cle ? "actif" : ""}`}
              disabled={!z.disponible}
              onClick={() => setZone(z.cle)}
              title={!z.disponible ? "Bientôt disponible" : barreReduite ? z.label : undefined}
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
              {!z.disponible && <span className="badge">à venir</span>}
            </button>
          ))}
        </nav>
      </aside>
      )}
      <div className="contenu-principal">
        <header className="entete">
          <div className="entete-gauche">
            <h1 className="titre-page">{TITRES_PAGE[zone]}</h1>
            <div className="entete-infos-boutique">
              <strong>{nomBoutique}</strong>
              <span className="sous-info">
              {" "}
              · {session.username} <span className="badge-role-entete">{session.role}</span>
            </span>
            </div>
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
            <button className="lien-deconnexion lien-deconnexion-entete" onClick={onDeconnexion}>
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
          {zoneAffichee === "tableauDeBord" && (
            <TableauDeBord session={session} onNaviguer={naviguer} />
          )}
          {zoneAffichee === "caisse" && <Caisse session={session} />}
          {zoneAffichee === "produits" && <Produits session={session} />}
          {zoneAffichee === "stock" && (
            <Stock
              session={session}
              filtreRuptureInitial={filtreRuptureInitial}
              lignesEntreeInitiales={lignesEntreeInitiales}
              onCommander={commanderProduit}
            />
          )}
          {zoneAffichee === "ventes" && <Ventes session={session} />}
          {zoneAffichee === "achats" && (
            <Achats
              session={session}
              ouvrirNouvelleCommande={ouvrirNouvelleCommande}
              lignesAchatInitiales={lignesAchatInitiales}
              onOuvertureConsommee={() => setOuvrirNouvelleCommande(false)}
            />
          )}
          {zoneAffichee === "clients" && (
            <Clients
              session={session}
              ongletInitial={ongletClientsInitial}
              statutCreditsInitial={statutCreditsInitial}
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
          {zoneAffichee === "reglages" && <Reglages session={session} onSessionMiseAJour={onSessionMiseAJour} />}
          {zoneAffichee === "notifications" && (
            <Notifications
              session={session}
              onLues={rafraichirNonLues}
              onNaviguer={naviguer}
              onCommander={commanderProduit}
            />
          )}
          {zoneAffichee === "messages" && <Messages session={session} onNaviguer={naviguer} />}
        </main>
      </div>
    </div>
  );
}
