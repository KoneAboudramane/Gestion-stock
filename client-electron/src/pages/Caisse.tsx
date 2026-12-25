import { useEffect, useMemo, useState } from "react";

import { ModaleDetaillerEnCaisse, grosDisponible, type GrosDisponible } from "../components/VenteAuDetail";
import { api } from "../api/client";
import type { ClientBoutique, OperateurMobileMoney, Reservation, Session, VarianteCatalogue, VenteCreee } from "../api/client";
import ChampMontant from "../components/ChampMontant";
import { CellulePhoto, Vignette } from "../components/ChoixPhoto";
import {
  ChampDateVente,
  dateVenteIso,
  erreurDateVente,
  estDateDifferee,
  libelleDateVente,
} from "../components/VenteApresCoupure";
import FactureVente from "../components/FactureVente";
import GrilleArticles, { BasculeAffichageArticles, lireAffichageArticles, retenirAffichageArticles } from "../components/GrilleArticles";
import ModaleConfirmation from "../components/ModaleConfirmation";
import { useDevise } from "../contexts/DeviseContext";
import { formaterMontant, normaliserTelephone, telephoneValide } from "../lib/formatage";
import { OPERATEURS_MOBILE_MONEY } from "../lib/libelles";
import { ModaleCommandesClients, type CommandePreparee } from "./CommandesClients";
import Icone from "../components/Icone";

interface LignePanier {
  varianteId: string;
  produitNom: string;
  reference: string;
  quantite: number;
  prixUnitaire: number;
  remise: number;
  prixAchat: number;
}

interface SelectionModaleVente {
  varianteId: string;
  quantite: number;
  prixUnitaire: number;
}

/** Article en déstockage vendu au moins à son prix de déstockage : la vente à
 * perte est alors voulue (Stock → Déstockage), on ne la bloque pas. */
function venteAPertePermise(variante: VarianteCatalogue | undefined, prixUnitaire: number): boolean {
  return !!variante && variante.prixNormal != null && prixUnitaire >= variante.prixVente;
}

function PrixCaisse({ variante, devise }: { variante: VarianteCatalogue; devise: string }) {
  if (variante.prixNormal == null) {
    return (
      <>
        {formaterMontant(variante.prixVente)} {devise}
      </>
    );
  }
  return (
    <>
      <s className="prix-barre">{formaterMontant(variante.prixNormal)}</s>
      {formaterMontant(variante.prixVente)} {devise} <span className="badge-destockage">Déstockage</span>
    </>
  );
}

/** « aujourd'hui », « hier », « il y a 3 j », « il y a 2 mois ». */
function depuisLe(date: string): string {
  const jours = Math.floor((Date.now() - new Date(date).getTime()) / 86_400_000);
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return "hier";
  if (jours < 31) return `il y a ${jours} j`;
  if (jours < 365) return `il y a ${Math.floor(jours / 30)} mois`;
  return `il y a ${Math.floor(jours / 365)} an(s)`;
}

export default function Caisse({ session }: { session: Session }) {
  const peutModifierPrix = !!session.permissions.modifier_prix;
  // Vente faite pendant une coupure de courant, saisie après coup (le patron l'a toujours).
  const peutSaisirApresCoupure = session.role === "Patron" || !!session.permissions.saisir_vente_differee;
  // Date réelle choisie dans « 📅 Aujourd'hui » (vide = vente du moment) ; remise à vide après chaque vente.
  const [dateVenteApresCoupure, setDateVenteApresCoupure] = useState("");
  const dateVenteChoisie = peutSaisirApresCoupure && estDateDifferee(dateVenteApresCoupure);
  const devise = useDevise();

  const [terme, setTerme] = useState("");
  const [suggestionsOuvertes, setSuggestionsOuvertes] = useState(false);
  const [modaleProduitsOuverte, setModaleProduitsOuverte] = useState(false);
  const [selectionModale, setSelectionModale] = useState<SelectionModaleVente[]>([]);
  const [erreurModale, setErreurModale] = useState<string | null>(null);
  const [modaleClientsOuverte, setModaleClientsOuverte] = useState(false);
  const [masquerRuptures, setMasquerRuptures] = useState(false);
  // Fenêtre des articles en liste ou en photos : choix retenu sur cet appareil.
  const [affichageArticles, setAffichageArticles] = useState(lireAffichageArticles);
  // Article de détail en rupture mais un article de gros en stock : la caisse
  // propose de détailler (tout vendeur peut le faire ici, l'opération est à son nom).
  const [detailEnCaisse, setDetailEnCaisse] = useState<{
    gros: GrosDisponible;
    variante: VarianteCatalogue;
    cible: "panier" | "modale";
  } | null>(null);
  const [aRejouer, setARejouer] = useState<{ varianteId: string; cible: "panier" | "modale" } | null>(null);
  const [confirmationAnnulation, setConfirmationAnnulation] = useState(false);
  // Infos de chaque client pour « Choisir un client » : crédit en cours (et
  // retard d'échéance), nombre d'achats et date du dernier achat.
  const [infosClients, setInfosClients] = useState<
    Record<string, { solde: number; enRetard: boolean; nombreAchats: number; dernierAchat: string | null }>
  >({});
  const [triClients, setTriClients] = useState<"frequence" | "nom" | "credit">("frequence");
  const [indexSurbrillance, setIndexSurbrillance] = useState(0);
  const [nouveauRegulierOuvert, setNouveauRegulierOuvert] = useState(false);
  const [catalogue, setCatalogue] = useState<VarianteCatalogue[]>([]);
  const [panier, setPanier] = useState<LignePanier[]>([]);
  const [depotId, setDepotId] = useState(session.depotId ?? "");
  const [clients, setClients] = useState<ClientBoutique[]>([]);
  const [clientId, setClientId] = useState("");
  const [clientTerme, setClientTerme] = useState("");
  const [clientRechercheReguliers, setClientRechercheReguliers] = useState("");
  const [ongletModaleClients, setOngletModaleClients] = useState<"reguliers" | "occasionnel">("reguliers");
  const [nouveauClientNom, setNouveauClientNom] = useState("");
  const [nouveauClientTelephone, setNouveauClientTelephone] = useState("");
  const [nouveauClientAdresse, setNouveauClientAdresse] = useState("");
  const [erreurModaleClients, setErreurModaleClients] = useState<string | null>(null);
  const [remiseGlobale, setRemiseGlobale] = useState("0");
  const [typeRemiseGlobale, setTypeRemiseGlobale] = useState<"montant" | "pourcentage">("montant");
  const [montantEspeces, setMontantEspeces] = useState("");
  const [montantRecuEspeces, setMontantRecuEspeces] = useState("");
  const [montantCredit, setMontantCredit] = useState("");
  const [montantMobileMoney, setMontantMobileMoney] = useState("");
  const [montantCompte, setMontantCompte] = useState("");
  // Argent que le client associé a laissé d'avance (👛 Compte client).
  const [soldeCompteClient, setSoldeCompteClient] = useState(0);
  // Champ de paiement le plus récemment saisi à la main par le caissier — sert
  // à déterminer quel(s) autre(s) champ(s) doivent s'ajuster automatiquement
  // pour que la somme des paiements colle toujours au Total net.
  const [dernierChampPaiement, setDernierChampPaiement] = useState<"especes" | "credit" | "mobileMoney" | "compte" | "aucun">(
    "aucun",
  );
  const [operateurMobileMoney, setOperateurMobileMoney] = useState<OperateurMobileMoney | "">("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [ticket, setTicket] = useState<VenteCreee | null>(null);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    // Si l'utilisateur a un dépôt assigné (Réglages), on l'utilise directement.
    // Sinon, on prend silencieusement le premier dépôt de la boutique — pas de
    // sélecteur en Caisse, le dépôt se configure dans Informations boutique.
    if (!session.depotId) {
      api.catalogue.listerDepots(session.boutiqueId).then((liste) => {
        if (liste[0]) setDepotId(liste[0].id);
      });
    }
    api.catalogue.listerClients(session.boutiqueId).then(setClients);
  }, [session.boutiqueId, session.depotId]);

  // Recharge la quantité disponible affichée dès que le dépôt change.
  useEffect(() => {
    api.catalogue.listerVariantesCatalogue(session.boutiqueId, depotId || undefined).then(setCatalogue);
  }, [session.boutiqueId, depotId]);

  // Stock réservé par les commandes clients du dépôt : la caisse avertit (sans
  // bloquer) quand la vente entame ce qui est promis à un client.
  const [reservationsDepot, setReservationsDepot] = useState<Reservation[]>([]);
  useEffect(() => {
    if (!depotId) return setReservationsDepot([]);
    api.commandesClient.reservations(session.boutiqueId, depotId).then(setReservationsDepot);
  }, [session.boutiqueId, depotId, catalogue]);

  // Quantité disponible affichée = quantité en dépôt moins ce qui est déjà
  // dans le panier — recalculée à chaque ajout/retrait/modif de quantité,
  // sans nouvelle requête (le stock réel ne bouge qu'à la validation de la vente).
  // Vignettes du catalogue (variante, sinon article), pour le panier.
  const vignettes = useMemo(() => new Map(catalogue.map((v) => [v.id, v.vignette ?? ""])), [catalogue]);

  const quantitesDisponiblesAjustees = useMemo(() => {
    const disponibles = new Map(catalogue.map((v) => [v.id, v.quantiteDisponible]));
    for (const ligne of panier) {
      const actuel = disponibles.get(ligne.varianteId);
      if (actuel !== undefined) {
        disponibles.set(ligne.varianteId, actuel - ligne.quantite);
      }
    }
    return disponibles;
  }, [catalogue, panier]);

  const avertissementsReserve = useMemo(() => {
    const stockParVariante = new Map(catalogue.map((v) => [v.id, v.quantiteDisponible]));
    return panier.flatMap((ligne) => {
      const reservation = reservationsDepot.find((r) => r.varianteId === ligne.varianteId);
      if (!reservation) return [];
      const libre = (stockParVariante.get(ligne.varianteId) ?? 0) - reservation.quantite;
      if (ligne.quantite <= libre) return [];
      const pour = reservation.commandes.map((c) => `${c.clientNom} (${c.numero})`).join(", ");
      return [
        `${ligne.produitNom} : ${formaterMontant(reservation.quantite)} réservé${reservation.quantite > 1 ? "s" : ""} pour ${pour}, ` +
          `il n'en reste que ${formaterMontant(Math.max(0, libre))} de libre.`,
      ];
    });
  }, [panier, catalogue, reservationsDepot]);

  // Le catalogue (listerVariantesCatalogue) ne renvoie déjà que les variantes
  // ayant une ligne de stock dans ce dépôt — un produit jamais stocké ici n'y
  // figure pas. Ici on ne fait plus que filtrer par recherche ;
  // une quantité à 0 (rupture) reste affichée mais grisée (voir plus bas).
  const catalogueFiltre = useMemo(() => {
    const q = terme.trim().toLowerCase();
    if (!q) return catalogue;
    return catalogue.filter(
      (v) =>
        v.produitNom.toLowerCase().includes(q) ||
        v.reference.toLowerCase().includes(q) ||
        v.codeBarres.toLowerCase().includes(q),
    );
  }, [catalogue, terme]);

  // Liste "Clients réguliers" du modal de sélection en Caisse — les clients
  // occasionnels n'y figurent jamais (voir electron/services/catalogue.ts).
  const clientsFiltres = useMemo(() => {
    const q = clientRechercheReguliers.trim().toLowerCase();
    const chiffres = q.replace(/\D/g, "");
    const trouves = !q
      ? clients
      : clients.filter(
          (c) => c.nom.toLowerCase().includes(q) || (chiffres.length >= 2 && (c.telephone ?? "").replace(/\D/g, "").includes(chiffres)),
        );
    const info = (id: string) => infosClients[id];
    return [...trouves].sort((a, b) => {
      if (triClients === "credit") return (info(b.id)?.solde ?? 0) - (info(a.id)?.solde ?? 0) || a.nom.localeCompare(b.nom, "fr");
      if (triClients === "frequence") {
        const ecart = (info(b.id)?.nombreAchats ?? 0) - (info(a.id)?.nombreAchats ?? 0);
        if (ecart !== 0) return ecart;
      }
      return a.nom.localeCompare(b.nom, "fr");
    });
  }, [clients, clientRechercheReguliers, infosClients, triClients]);

  // Surbrillance clavier (↑ ↓ Entrée) : revient en tête à chaque recherche.
  useEffect(() => setIndexSurbrillance(0), [clientRechercheReguliers, triClients]);

  function naviguerClients(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const pas = e.key === "ArrowDown" ? 1 : -1;
      setIndexSurbrillance((i) => Math.min(Math.max(0, i + pas), Math.max(0, clientsFiltres.length - 1)));
      requestAnimationFrame(() =>
        document.querySelector(".catalogue-clients-reguliers tr.ligne-surbrillance")?.scrollIntoView({ block: "nearest" }),
      );
    } else if (e.key === "Enter" && clientsFiltres[indexSurbrillance]) {
      e.preventDefault();
      choisirClient(clientsFiltres[indexSurbrillance]);
    }
  }

  useEffect(() => {
    if (!modaleClientsOuverte) return;
    Promise.all([api.clients.lister(session.boutiqueId), api.credits.lister(session.boutiqueId, undefined, "en_cours")]).then(([liste, credits]) => {
      const enRetard = new Set(credits.filter((c) => c.prochaineEcheance?.enRetard).map((c) => c.clientId));
      setInfosClients(
        Object.fromEntries(
          liste.map((c) => [
            c.id,
            { solde: c.soldeCredit, enRetard: enRetard.has(c.id), nombreAchats: c.nombreAchats, dernierAchat: c.dernierAchat },
          ]),
        ),
      );
    });
  }, [modaleClientsOuverte, session.boutiqueId]);

  function retirerClient() {
    setClientId("");
    setClientTerme("");
    fermerModaleClients();
  }

  const catalogueModale = masquerRuptures
    ? catalogueFiltre.filter(
        (v) =>
          (quantitesDisponiblesAjustees.get(v.id) ?? v.quantiteDisponible) > 0 ||
          selectionModale.some((s) => s.varianteId === v.id),
      )
    : catalogueFiltre;
  // Colonne « Photo » de la fenêtre des articles : dès qu'un article affiché en a une.
  const catalogueAvecPhotos = catalogueModale.some((v) => v.vignette);

  /** Photo en grand d'un article de la caisse : celle de la variante, sinon celle de l'article. */
  async function grandePhotoVariante(produitId: string, varianteId: string): Promise<string> {
    const detail = await api.produits.obtenir(produitId);
    return detail?.variantes.find((v) => v.id === varianteId)?.photoGrande || detail?.photoGrande || "";
  }

  function choisirClient(client: ClientBoutique) {
    setClientId(client.id);
    setClientTerme(client.nom);
    fermerModaleClients();
  }

  function fermerModaleClients() {
    setModaleClientsOuverte(false);
    setClientRechercheReguliers("");
    setOngletModaleClients("reguliers");
    setNouveauClientNom("");
    setNouveauClientTelephone("");
    setNouveauClientAdresse("");
    setErreurModaleClients(null);
    setNouveauRegulierOuvert(false);
  }

  // Client "de passage" : saisi à la volée pour une vente à crédit, jamais
  // ajouté au répertoire clients (est_permanent = false) — voir mémoire
  // projet "clients permanents vs occasionnels".
  async function confirmerCreationClient(permanent: boolean) {
    const nom = nouveauClientNom.trim();
    if (!nom) {
      setErreurModaleClients("Le nom complet est obligatoire.");
      return;
    }
    const telephone = nouveauClientTelephone.trim();
    if (telephone && !telephoneValide(telephone)) {
      setErreurModaleClients("Téléphone au format international requis, ex. +2250712345678.");
      return;
    }
    const adresse = nouveauClientAdresse.trim();
    const resultat = await api.clients.creer(session.boutiqueId, nom, telephone, adresse, permanent);
    if (resultat.succes) {
      const client = { id: resultat.resultat, nom, telephone, adresse };
      if (permanent) setClients((actuels) => [...actuels, client]);
      choisirClient(client);
    } else {
      setErreurModaleClients(resultat.message);
    }
  }

  async function proposerDetail(variante: VarianteCatalogue, cible: "panier" | "modale") {
    const gros = depotId ? await grosDisponible(variante.id, depotId) : null;
    if (gros) {
      setDetailEnCaisse({ gros, variante, cible });
      return;
    }
    // Pas de carton à déballer : la vente est impossible, la commande se fait à part.
    const message = `"${variante.produitNom}" est en rupture dans ce dépôt : impossible de le vendre. Pour le livrer plus tard, utilisez « Passer commande ».`;
    if (cible === "panier") setErreur(message);
    else setErreurModale(message);
  }

  // Après un détaillage en caisse : le catalogue rechargé, on rejoue l'ajout.
  useEffect(() => {
    if (!aRejouer) return;
    const variante = catalogue.find((c) => c.id === aRejouer.varianteId);
    setARejouer(null);
    if (!variante) return;
    if (aRejouer.cible === "panier") ajouterAuPanier(variante);
    else selectionnerProduitModale(variante);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogue]);

  function ajouterAuPanier(variante: VarianteCatalogue) {
    const quantiteAjustee = quantitesDisponiblesAjustees.get(variante.id) ?? variante.quantiteDisponible;
    if (quantiteAjustee <= 0) {
      proposerDetail(variante, "panier");
      return;
    }
    setErreur(null);
    setPanier((actuel) => {
      const existant = actuel.find((l) => l.varianteId === variante.id);
      if (existant) {
        return actuel.map((l) =>
          l.varianteId === variante.id ? { ...l, quantite: l.quantite + 1 } : l,
        );
      }
      return [
        ...actuel,
        {
          varianteId: variante.id,
          produitNom: variante.produitNom,
          reference: variante.reference,
          quantite: 1,
          prixUnitaire: variante.prixVente,
          remise: 0,
          prixAchat: variante.prixAchat,
        },
      ];
    });
    setTerme("");
  }

  function selectionnerProduitModale(variante: VarianteCatalogue) {
    const quantiteAjustee = quantitesDisponiblesAjustees.get(variante.id) ?? variante.quantiteDisponible;
    const dejaSelectionnee = selectionModale.find((s) => s.varianteId === variante.id)?.quantite ?? 0;
    if (quantiteAjustee - dejaSelectionnee <= 0) {
      proposerDetail(variante, "modale");
      return;
    }
    setErreurModale(null);
    setSelectionModale((actuel) => {
      const existant = actuel.find((s) => s.varianteId === variante.id);
      if (existant) {
        return actuel.map((s) => (s.varianteId === variante.id ? { ...s, quantite: s.quantite + 1 } : s));
      }
      return [...actuel, { varianteId: variante.id, quantite: 1, prixUnitaire: variante.prixVente }];
    });
  }

  function deselectionnerModale(varianteId: string) {
    setSelectionModale((actuel) => actuel.filter((s) => s.varianteId !== varianteId));
  }

  function modifierPrixSelectionModale(varianteId: string, prix: number) {
    setSelectionModale((actuel) => actuel.map((s) => (s.varianteId === varianteId ? { ...s, prixUnitaire: prix } : s)));
  }

  function modifierQuantiteSelectionModale(varianteId: string, quantite: number) {
    if (quantite <= 0) {
      setSelectionModale((actuel) => actuel.filter((s) => s.varianteId !== varianteId));
      return;
    }
    setSelectionModale((actuel) => actuel.map((s) => (s.varianteId === varianteId ? { ...s, quantite } : s)));
  }

  function fermerModaleProduits() {
    setModaleProduitsOuverte(false);
    setSelectionModale([]);
    setErreurModale(null);
  }

  function confirmerSelectionModale() {
    if (selectionModale.length === 0) {
      setErreurModale("Sélectionnez au moins un article.");
      return;
    }
    const ligneSousPrixAchat = selectionModale.find((s) => {
      const v = catalogue.find((c) => c.id === s.varianteId);
      return v && s.prixUnitaire < v.prixAchat && !venteAPertePermise(v, s.prixUnitaire);
    });
    if (ligneSousPrixAchat) {
      const v = catalogue.find((c) => c.id === ligneSousPrixAchat.varianteId);
      setErreurModale(`Le prix de vente de "${v?.produitNom}" ne peut pas être inférieur au prix d'achat.`);
      return;
    }
    setPanier((actuel) => {
      let resultat = actuel;
      for (const s of selectionModale) {
        const v = catalogue.find((c) => c.id === s.varianteId);
        if (!v) continue;
        const existant = resultat.find((l) => l.varianteId === s.varianteId);
        if (existant) {
          resultat = resultat.map((l) =>
            l.varianteId === s.varianteId
              ? { ...l, quantite: l.quantite + s.quantite, prixUnitaire: s.prixUnitaire }
              : l,
          );
        } else {
          resultat = [
            ...resultat,
            {
              varianteId: v.id,
              produitNom: v.produitNom,
              reference: v.reference,
              quantite: s.quantite,
              prixUnitaire: s.prixUnitaire,
              remise: 0,
              prixAchat: v.prixAchat,
            },
          ];
        }
      }
      return resultat;
    });
    setTerme("");
    setSelectionModale([]);
    setErreurModale(null);
    setModaleProduitsOuverte(false);
  }

  function modifierLigne(varianteId: string, champs: Partial<LignePanier>) {
    setPanier((actuel) => actuel.map((l) => (l.varianteId === varianteId ? { ...l, ...champs } : l)));
  }

  function retirerLigne(varianteId: string) {
    setPanier((actuel) => actuel.filter((l) => l.varianteId !== varianteId));
  }

  const lignesCalculees = useMemo(
    () =>
      panier.map((l) => {
        const sousTotal = Math.round(l.quantite * l.prixUnitaire - l.remise);
        const variante = catalogue.find((v) => v.id === l.varianteId);
        const sousPrixAchat =
          sousTotal < Math.round(l.quantite * l.prixAchat) && !venteAPertePermise(variante, l.prixUnitaire);
        return { ...l, sousTotal, sousPrixAchat, enDestockage: variante?.prixNormal != null };
      }),
    [panier, catalogue],
  );
  const totalBrut = lignesCalculees.reduce((somme, l) => somme + l.sousTotal, 0);
  const remiseGlobaleNombre =
    typeRemiseGlobale === "pourcentage"
      ? Math.round((totalBrut * (Number(remiseGlobale) || 0)) / 100)
      : Number(remiseGlobale) || 0;
  const totalNet = Math.round(totalBrut - remiseGlobaleNombre);

  // Dans le modal Vente, le panier déjà confirmé n'inclut pas encore la sélection en
  // cours — on ajoute son montant pour que Total brut/net bougent en direct pendant
  // qu'on choisit les produits, avant même de cliquer sur Confirmer.
  const totalSelectionModale = selectionModale.reduce(
    (somme, s) => somme + Math.round(s.quantite * s.prixUnitaire),
    0,
  );
  const totalBrutModale = totalBrut + totalSelectionModale;
  const remiseGlobaleNombreModale =
    typeRemiseGlobale === "pourcentage"
      ? Math.round((totalBrutModale * (Number(remiseGlobale) || 0)) / 100)
      : Number(remiseGlobale) || 0;
  const totalNetModale = Math.round(totalBrutModale - remiseGlobaleNombreModale);
  const totalPaiements =
    (Number(montantEspeces) || 0) + (Number(montantCredit) || 0) +
    (Number(montantMobileMoney) || 0) +
    (Number(montantCompte) || 0);
  const creditSansClient = (Number(montantCredit) || 0) > 0 && !clientId;

  // Solde du compte du client associé : propose « 👛 Compte client » comme moyen de paiement.
  useEffect(() => {
    setMontantCompte("");
    if (!clientId) {
      setSoldeCompteClient(0);
      return;
    }
    api.comptesTiers.compteClient(clientId).then((c) => setSoldeCompteClient(c.solde));
  }, [clientId]);

  // Les 3 champs de paiement restent toujours cohérents avec le Total net : le
  // champ que le caissier vient de saisir à la main (Espèces, Crédit ou Mobile
  // Money) est respecté tel quel, et un seul autre champ absorbe automatiquement
  // le reste pour que la somme colle toujours au Total net. Par défaut (aucune
  // saisie), Espèces reçoit le total en entier ; dès que le caissier touche
  // Crédit ou Mobile Money, c'est Espèces qui s'ajuste ; s'il touche Espèces
  // lui-même, c'est Crédit qui absorbe la différence.
  useEffect(() => {
    const especes = Number(montantEspeces) || 0;
    const credit = Number(montantCredit) || 0;
    const mobileMoney = Number(montantMobileMoney) || 0;
    const compte = Number(montantCompte) || 0;

    if (dernierChampPaiement === "especes") {
      const reste = totalNet - especes - mobileMoney - compte;
      setMontantCredit(reste > 0 ? String(reste) : "");
    } else {
      const reste = totalNet - credit - mobileMoney - compte;
      setMontantEspeces(reste > 0 ? String(reste) : "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalNet, montantEspeces, montantCredit, montantMobileMoney, montantCompte, dernierChampPaiement]);

  /** Premier article du panier qui dépasse le stock du dépôt (vente impossible, commande possible). */
  function depassementStock(): string | null {
    const stock = new Map(catalogue.map((v) => [v.id, v.quantiteDisponible]));
    for (const l of panier) {
      const disponible = stock.get(l.varianteId) ?? 0;
      if (l.quantite > disponible) {
        return `Stock insuffisant pour "${l.produitNom}" (${formaterMontant(Math.max(0, disponible))} en stock) : la vente est impossible. Utilisez « Passer commande » pour le livrer plus tard.`;
      }
    }
    return null;
  }

  async function validerVente() {
    setErreur(null);
    if (panier.length === 0) {
      setErreur("Le panier est vide.");
      return;
    }
    const depassement = depassementStock();
    if (depassement) {
      setErreur(depassement);
      return;
    }
    if (!depotId) {
      setErreur("Choisissez un dépôt.");
      return;
    }
    const ligneSousPrixAchat = lignesCalculees.find((l) => l.sousPrixAchat);
    if (ligneSousPrixAchat) {
      setErreur(`Le prix de vente de "${ligneSousPrixAchat.produitNom}" ne peut pas être inférieur au prix d'achat.`);
      return;
    }
    if (totalPaiements !== totalNet) {
      setErreur(`La somme des paiements (${totalPaiements}) doit égaler le total (${totalNet}).`);
      return;
    }
    const utiliseCredit = (Number(montantCredit) || 0) > 0;
    if (utiliseCredit && !clientId) {
      setErreur("Choisissez un client pour une vente à crédit.");
      return;
    }
    const utiliseMobileMoney = (Number(montantMobileMoney) || 0) > 0;
    if (utiliseMobileMoney && !operateurMobileMoney) {
      setErreur("Choisissez un opérateur Mobile Money.");
      return;
    }
    const avecDateReelle = dateVenteChoisie;
    if (avecDateReelle) {
      const erreurDate = erreurDateVente(dateVenteApresCoupure);
      if (erreurDate) {
        setErreur(erreurDate);
        return;
      }
    }

    const montantCompteNombre = Number(montantCompte) || 0;
    if (montantCompteNombre > 0 && (!clientId || montantCompteNombre > soldeCompteClient)) {
      setErreur("Le compte du client ne suffit pas.");
      return;
    }

    const paiementsAEnvoyer = [
      ...((Number(montantEspeces) || 0) > 0 ? [{ mode: "especes" as const, montant: Number(montantEspeces) }] : []),
      ...(utiliseCredit ? [{ mode: "credit" as const, montant: Number(montantCredit) }] : []),
      ...(utiliseMobileMoney
        ? [{ mode: "mobile_money" as const, operateur: operateurMobileMoney, montant: Number(montantMobileMoney) }]
        : []),
      ...(montantCompteNombre > 0 ? [{ mode: "compte_client" as const, montant: montantCompteNombre }] : []),
    ];

    setEnCours(true);
    try {
      const resultat = await api.ventes.creer({
        boutiqueId: session.boutiqueId,
        depotId,
        utilisateurId: session.utilisateurId,
        clientId: clientId || null,
        statut: utiliseCredit ? "credit" : "payee",
        lignes: panier.map((l) => ({
          varianteId: l.varianteId,
          quantite: l.quantite,
          prixUnitaire: l.prixUnitaire,
          remise: l.remise,
        })),
        paiements: paiementsAEnvoyer,
        remiseGlobale: remiseGlobaleNombre,
        dateVente: avecDateReelle ? dateVenteIso(dateVenteApresCoupure) : null,
      });
      if (resultat.succes) {
        setTicket(resultat.vente);
        // Le stock réellement décrémenté par la vente doit se refléter dans le
        // catalogue affiché (quantités disponibles), pas seulement dans le
        // panier local qui vient d'être vidé.
        api.catalogue.listerVariantesCatalogue(session.boutiqueId, depotId || undefined).then(setCatalogue);
        setPanier([]);
        setMontantEspeces("");
        setMontantRecuEspeces("");
        setMontantCredit("");
        setMontantMobileMoney("");
        setMontantCompte("");
        setOperateurMobileMoney("");
        setDernierChampPaiement("aucun");
        setRemiseGlobale("0");
        setTypeRemiseGlobale("montant");
        setClientId("");
        setClientTerme("");
        setDateVenteApresCoupure("");
      } else {
        setErreur(resultat.message);
      }
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur inattendue.");
    } finally {
      setEnCours(false);
    }
  }

  // --- Passer commande : ouvre le formulaire « Nouvelle commande » (le même que dans
  // Clients → Commandes clients), pré-rempli avec le panier s'il n'est pas vide. ---
  const [commandePreparee, setCommandePreparee] = useState<CommandePreparee | null>(null);
  const [infoCaisse, setInfoCaisse] = useState<string | null>(null);

  useEffect(() => {
    if (panier.length > 0) setInfoCaisse(null);
  }, [panier.length]);

  function ouvrirMiseEnCommande() {
    setErreur(null);
    setInfoCaisse(null);
    setCommandePreparee({
      clientId: clientId || undefined,
      clientNom: clientTerme,
      depotId: depotId || undefined,
      // Prix de la commande = prix après la remise de la ligne.
      lignes: lignesCalculees.map((l) => ({
        varianteId: l.varianteId,
        produitNom: l.produitNom,
        reference: l.reference,
        quantite: l.quantite,
        prixUnitaire: Math.round((l.sousTotal / l.quantite) * 100) / 100,
      })),
      avertissement:
        panier.length > 0 && remiseGlobaleNombre > 0
          ? "La remise globale du panier n'est pas reprise dans la commande : ajustez les prix si besoin."
          : undefined,
    });
  }

  // Aucun des 3 champs de paiement ne doit dépasser le Total net, saisi seul.
  function plafonnerMontantPaiement(valeur: string): string {
    return (Number(valeur) || 0) > totalNet ? String(totalNet) : valeur;
  }

  function annulerVente() {
    setErreur(null);
    setPanier([]);
    setTerme("");
    setMontantEspeces("");
    setMontantRecuEspeces("");
    setMontantCredit("");
    setMontantMobileMoney("");
    setMontantCompte("");
    setOperateurMobileMoney("");
    setDernierChampPaiement("aucun");
    setRemiseGlobale("0");
    setTypeRemiseGlobale("montant");
    setClientId("");
    setClientTerme("");
    setDateVenteApresCoupure("");
  }

  if (ticket) {
    return (
      <div className="page-facture-vente">
        <FactureVente
          venteId={ticket.id}
          session={session}
          labelRetour="Nouvelle vente"
          onRetour={() => setTicket(null)}
        />
      </div>
    );
  }

  return (
    <div className="caisse">
      <div className="carte-caisse-principale">
        <div className="colonne-caisse colonne-recherche-vente">
          <h4 className="titre-colonne-caisse">Article</h4>
          <div className="recherche-produit-combobox">
            <button
              type="button"
              className="bouton-ajouter-produit-dans-champ"
              title="Ajouter des articles"
              onClick={() => setModaleProduitsOuverte(true)}
            >
              +
            </button>
            <input
              className="champ-recherche champ-recherche-avec-bouton"
              placeholder="Rechercher un article ou scanner un code-barres…"
              value={terme}
              onChange={(e) => {
                setTerme(e.target.value);
                setSuggestionsOuvertes(true);
              }}
              onFocus={() => setSuggestionsOuvertes(true)}
              onBlur={() => setTimeout(() => setSuggestionsOuvertes(false), 150)}
              autoFocus
            />
            {suggestionsOuvertes && terme.trim() && (
              <ul className="suggestions-produit-recherche">
                {catalogueFiltre.slice(0, 8).map((v) => {
                  const quantiteAjustee = quantitesDisponiblesAjustees.get(v.id) ?? v.quantiteDisponible;
                  const enRupture = quantiteAjustee <= 0;
                  return (
                    <li
                      key={v.id}
                      className={enRupture ? "ligne-rupture" : undefined}
                      onMouseDown={() => ajouterAuPanier(v)}
                    >
                      <span>
                        <Vignette src={v.vignette ?? ""} taille={28} />
                        {v.produitNom}
                        {v.reference && ` (${v.reference})`}
                      </span>
                      <span className="suggestion-produit-details">
                        {quantiteAjustee <= v.seuilAlerte ? (
                          <span className="badge-rupture">{quantiteAjustee}</span>
                        ) : (
                          quantiteAjustee
                        )}
                        {" · "}
                        <PrixCaisse variante={v} devise={devise} />
                      </span>
                    </li>
                  );
                })}
                {catalogueFiltre.length === 0 && (
                  <li className="suggestion-produit-vide">Aucun article ne correspond.</li>
                )}
              </ul>
            )}
          </div>
          <div className="actions-bas-article">
            <button
              type="button"
              className="bouton-annuler-vente"
              disabled={enCours}
              onClick={() => (panier.length > 0 ? setConfirmationAnnulation(true) : annulerVente())}
            >
              Annuler la vente
            </button>
            <div className="actions-bas-article-ligne">
              <button
                type="button"
                className="bouton-mettre-en-commande"
                disabled={enCours}
                title="Enregistrer une commande client, à livrer plus tard (le stock ne bouge pas). Le panier en cours la pré-remplit."
                onClick={ouvrirMiseEnCommande}
              >
                <Icone nom="commande" /> Passer commande
              </button>
              {peutSaisirApresCoupure && (
                <ChampDateVente valeur={dateVenteApresCoupure} onValeur={setDateVenteApresCoupure} disabled={enCours} />
              )}
            </div>
          </div>
        </div>

        <div className="colonne-caisse colonne-modes-paiement">
          <h4 className="titre-colonne-caisse">Paiement</h4>
          <div className="bloc-paiement">
            <label>Espèces</label>
            <ChampMontant
              placeholder="Montant"
              value={montantEspeces === "0" ? "" : montantEspeces}
              onChange={(v) => {
                setMontantEspeces(plafonnerMontantPaiement(v));
                setDernierChampPaiement("especes");
              }}
            />
          </div>

          <div className="bloc-paiement">
            <label>Crédit</label>
            <ChampMontant
              placeholder="Montant"
              value={montantCredit}
              onChange={(v) => {
                setMontantCredit(plafonnerMontantPaiement(v));
                setDernierChampPaiement("credit");
              }}
            />
          </div>

          <div className="bloc-paiement">
            <div className="ligne-mobile-money">
              <select
                value={operateurMobileMoney}
                onChange={(e) => setOperateurMobileMoney(e.target.value as OperateurMobileMoney)}
              >
                <option value="">Mobile Money</option>
                {OPERATEURS_MOBILE_MONEY.map((o) => (
                  <option key={o.valeur} value={o.valeur}>
                    {o.label}
                  </option>
                ))}
              </select>
              <ChampMontant
                placeholder="Montant"
                value={montantMobileMoney}
                onChange={(v) => {
                  setMontantMobileMoney(plafonnerMontantPaiement(v));
                  setDernierChampPaiement("mobileMoney");
                }}
              />
            </div>
          </div>

          <div className="bloc-paiement">
            <label>Client</label>
            <button
              type="button"
              className="bouton-choisir-client"
              onClick={() => setModaleClientsOuverte(true)}
            >
              {clientId ? clientTerme : "Associer un client"}
            </button>
          </div>

          {clientId && soldeCompteClient > 0 && (
            <div className="bloc-paiement bloc-paiement-compte">
              <label title="Argent que le client a laissé d'avance">Compte</label>
              <ChampMontant
                placeholder={`Dispo. ${formaterMontant(soldeCompteClient)}`}
                title={`Disponible sur le compte du client : ${formaterMontant(soldeCompteClient)}`}
                value={montantCompte}
                onChange={(v) => {
                  const plafond = Math.min(totalNet, soldeCompteClient);
                  setMontantCompte((Number(v) || 0) > plafond ? String(plafond) : v);
                  setDernierChampPaiement("compte");
                }}
              />
            </div>
          )}
        </div>

        <div className="colonne-caisse colonne-totaux">
          <div className="bloc-total-net">
            <div className="total-net-entete">
              <span className="total-net-label">Total net</span>
              <span className="total-net-montant">
                {formaterMontant(totalNet)} {devise}
              </span>
            </div>
          </div>
          <div className="zone-erreur-vente">
            {infoCaisse && <div className="message-succes">{infoCaisse}</div>}
            {erreur && <div className="message-erreur">{erreur}</div>}
            {avertissementsReserve.map((texte) => (
              <div key={texte} className="message-avertissement-reserve">
                <Icone nom="attention" /> {texte}
              </div>
            ))}
          </div>
          <div className="boutons-validation">
            <button
              className={`bouton-valider${dateVenteChoisie ? " bouton-valider--date-choisie" : ""}`}
              disabled={enCours || creditSansClient}
              title={creditSansClient ? "Choisissez un client pour une vente à crédit." : undefined}
              onClick={validerVente}
            >
              {enCours
                ? "Confirmation…"
                : dateVenteChoisie
                  ? `Confirmer la vente du ${libelleDateVente(dateVenteApresCoupure)}`
                  : "Confirmer la vente"}
            </button>
          </div>
        </div>
      </div>

      {detailEnCaisse && (
        <ModaleDetaillerEnCaisse
          session={session}
          gros={detailEnCaisse.gros}
          detailNom={detailEnCaisse.variante.produitNom}
          depotId={depotId}
          onAnnuler={() => setDetailEnCaisse(null)}
          onTermine={() => {
            setARejouer({ varianteId: detailEnCaisse.variante.id, cible: detailEnCaisse.cible });
            setDetailEnCaisse(null);
            api.catalogue.listerVariantesCatalogue(session.boutiqueId, depotId || undefined).then(setCatalogue);
          }}
        />
      )}
      {commandePreparee && (
        <ModaleCommandesClients
          session={session}
          nouvelle={commandePreparee}
          onFermer={() => setCommandePreparee(null)}
          onCreee={(texte) => {
            // Le panier est devenu une commande : la caisse repart à vide.
            annulerVente();
            setInfoCaisse(`${texte} Vous la retrouvez dans Clients → Commandes clients.`);
          }}
        />
      )}
      {confirmationAnnulation && (
        <ModaleConfirmation
          titre="Annuler la vente en cours ?"
          description={`Le panier (${lignesCalculees.length} article(s), ${formaterMontant(totalNet)} ${devise}) sera vidé. Rien n'a encore été enregistré.`}
          labelConfirmer="Vider le panier"
          dangereux
          onAnnuler={() => setConfirmationAnnulation(false)}
          onConfirmer={() => {
            setConfirmationAnnulation(false);
            annulerVente();
          }}
        />
      )}

      {modaleProduitsOuverte && (
        <div className="fond-modale" onClick={fermerModaleProduits}>
          <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
            <div className="modale-entete">
              <h3>Ajouter des articles</h3>
              <button type="button" className="lien bouton-retour" onClick={fermerModaleProduits}>
                ← Retour
              </button>
            </div>
            <div className="modale-corps">
              <div className="ajustements-modale">
                <div className="ajustements-modale-corps">
                  <div className="remise-globale-entete">
                    <div className="champ-remise-globale">
                      <ChampMontant
                        placeholder="Remise"
                        value={remiseGlobale === "0" ? "" : remiseGlobale}
                        onChange={setRemiseGlobale}
                      />
                      <select
                        value={typeRemiseGlobale}
                        onChange={(e) => setTypeRemiseGlobale(e.target.value as "montant" | "pourcentage")}
                      >
                        <option value="montant">{devise}</option>
                        <option value="pourcentage">%</option>
                      </select>
                    </div>
                  </div>
                  <div className="bloc-total-net">
                    <div className="total-net-entete">
                      Total net : {formaterMontant(totalNetModale)} {devise}
                    </div>
                    <div className="total-brut-inline">
                      Total brut : {formaterMontant(totalBrutModale)} {devise}
                    </div>
                  </div>
                  <button type="button" className="bouton-valider" onClick={confirmerSelectionModale}>
                    {selectionModale.length > 0
                      ? `Ajouter au panier (${selectionModale.length} article(s) · ${formaterMontant(totalSelectionModale)} ${devise})`
                      : "Ajouter au panier"}
                  </button>
                </div>
              </div>
              {erreurModale && <div className="message-erreur">{erreurModale}</div>}
              <div className="ligne-recherche-monnaie">
                <input
                  className="champ-recherche"
                  placeholder="Rechercher un article ou scanner un code-barres…"
                  value={terme}
                  onChange={(e) => setTerme(e.target.value)}
                  autoFocus
                />
                <label className="case-masquer-ruptures">
                  <input type="checkbox" checked={masquerRuptures} onChange={(e) => setMasquerRuptures(e.target.checked)} />
                  Masquer les ruptures
                </label>
                <BasculeAffichageArticles
                  affichage={affichageArticles}
                  onChange={(affichage) => {
                    setAffichageArticles(affichage);
                    retenirAffichageArticles(affichage);
                  }}
                />
                <div className="calculette-monnaie">
                  <ChampMontant
                    placeholder="Montant reçu"
                    value={montantRecuEspeces}
                    onChange={setMontantRecuEspeces}
                  />
                  <div className="monnaie-a-rendre">
                    <span>Monnaie à rendre</span>
                    <strong>
                      {formaterMontant(Math.max(0, (Number(montantRecuEspeces) || 0) - totalNetModale))}{" "}
                      {devise}
                    </strong>
                  </div>
                </div>
              </div>
              {affichageArticles === "photos" ? (
                <GrilleArticles
                  articles={catalogueModale}
                  catalogue={catalogue}
                  recherche={terme}
                  onEffacerRecherche={() => setTerme("")}
                  quantiteDisponible={(v) => quantitesDisponiblesAjustees.get(v.id) ?? v.quantiteDisponible}
                  quantiteChoisie={(v) => selectionModale.find((s) => s.varianteId === v.id)?.quantite ?? 0}
                  prix={(v) => {
                    const selection = selectionModale.find((s) => s.varianteId === v.id);
                    // Prix changé à la main dans la liste : c'est lui qui sera facturé.
                    return selection && selection.prixUnitaire !== v.prixVente ? (
                      `${formaterMontant(selection.prixUnitaire)} ${devise}`
                    ) : (
                      <PrixCaisse variante={v} devise={devise} />
                    );
                  }}
                  chargerPhoto={grandePhotoVariante}
                  onAjouter={selectionnerProduitModale}
                  onQuantite={(v, quantite) => modifierQuantiteSelectionModale(v.id, quantite)}
                />
              ) : (
                <div className="catalogue-caisse">
                  <table className="tableau-catalogue">
                    <thead>
                      <tr>
                        <th>N°</th>
                        {catalogueAvecPhotos && <th className="colonne-photo">Photo</th>}
                        <th>Référence</th>
                        <th>Désignation</th>
                        <th>Qté disponible</th>
                        <th>Prix de vente</th>
                        <th>Qté sélectionnée</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {catalogueModale.map((v, index) => {
                        const quantiteBase = quantitesDisponiblesAjustees.get(v.id) ?? v.quantiteDisponible;
                        const selection = selectionModale.find((s) => s.varianteId === v.id);
                        const estSelectionnee = !!selection;
                        const quantiteAjustee = quantiteBase - (selection?.quantite ?? 0);
                        const enRupture = quantiteAjustee <= 0;
                        return (
                          <tr
                            key={v.id}
                            tabIndex={0}
                            role="button"
                            aria-pressed={estSelectionnee}
                            className={
                              [enRupture && !estSelectionnee ? "ligne-rupture" : "", estSelectionnee ? "ligne-selectionnee" : ""]
                                .filter(Boolean)
                                .join(" ") || undefined
                            }
                            onClick={() => selectionnerProduitModale(v)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                selectionnerProduitModale(v);
                              }
                            }}
                          >
                            <td>{index + 1}</td>
                            {catalogueAvecPhotos && (
                              <td className="colonne-photo">
                                <CellulePhoto
                                  vignette={v.vignette ?? ""}
                                  titre={v.produitNom}
                                  chargerGrande={() => grandePhotoVariante(v.produitId, v.id)}
                                />
                              </td>
                            )}
                            <td>{v.reference || ""}</td>
                            <td>
                              {v.produitNom}
                            </td>
                            <td>
                              {quantiteAjustee <= v.seuilAlerte ? (
                                <span className="badge-rupture">{quantiteAjustee}</span>
                              ) : (
                                quantiteAjustee
                              )}
                            </td>
                            <td onClick={selection ? (e) => e.stopPropagation() : undefined}>
                              {selection ? (
                                <ChampMontant
                                  className={
                                    selection.prixUnitaire < v.prixAchat && !venteAPertePermise(v, selection.prixUnitaire)
                                      ? "champ-invalide"
                                      : undefined
                                  }
                                  title={
                                    selection.prixUnitaire < v.prixAchat
                                      ? "Le prix de vente est inférieur au prix d'achat."
                                      : undefined
                                  }
                                  value={String(selection.prixUnitaire)}
                                  onChange={(valeur) => modifierPrixSelectionModale(v.id, Number(valeur) || 0)}
                                />
                              ) : (
                                <PrixCaisse variante={v} devise={devise} />
                              )}
                            </td>
                            <td onClick={selection ? (e) => e.stopPropagation() : undefined}>
                              {selection ? (
                                <div className="qte-selection-controle">
                                  <input
                                    className="champ-quantite"
                                    type="number"
                                    min={0.01}
                                    step="any"
                                    value={selection.quantite}
                                    onChange={(e) =>
                                      modifierQuantiteSelectionModale(v.id, Number(e.target.value) || 0)
                                    }
                                  />
                                  <button
                                    type="button"
                                    className="bouton-deselection"
                                    onClick={() => deselectionnerModale(v.id)}
                                    title="Retirer de la sélection"
                                  >
                                    <Icone nom="fermer" />
                                  </button>
                                </div>
                              ) : null}
                            </td>
                            <td>
                              {selection
                                ? `${formaterMontant(Math.round(selection.quantite * selection.prixUnitaire))} ${devise}`
                                : ""}
                            </td>
                          </tr>
                        );
                      })}
                      {catalogueModale.length === 0 && (
                        <tr>
                          <td colSpan={7} className="liste-vide">
                            Aucun article ne correspond.
                          </td>
                        </tr>
                      )}
                      {/* Lignes vides pour que le tableau soit déjà tracé (grille visible,
                          au moins 10 lignes) même quand peu d'articles correspondent. */}
                      {catalogueModale.length > 0 &&
                        Array.from({ length: Math.max(0, 10 - catalogueModale.length) }).map((_, i) => (
                          <tr key={`vide-${i}`} className="ligne-groupe-vide">
                            <td>&nbsp;</td>
                            {catalogueAvecPhotos && <td className="colonne-photo">&nbsp;</td>}
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {modaleClientsOuverte && (
        <div className="fond-modale" onClick={fermerModaleClients}>
          <div className="modale-selection-produits" onClick={(e) => e.stopPropagation()}>
            <div className="modale-entete">
              <h3>Choisir un client</h3>
              <button type="button" className="lien bouton-retour" onClick={fermerModaleClients}>
                ← Retour
              </button>
            </div>
            <div className="modale-avec-menu">
              <nav className="menu-modale">
                <button
                  type="button"
                  className={ongletModaleClients === "reguliers" ? "actif" : ""}
                  onClick={() => setOngletModaleClients("reguliers")}
                >
                  <span className="icone-menu-modale"><Icone nom="clients" /></span>
                  Clients réguliers
                  <span className="compteur-menu-modale">{clients.length}</span>
                </button>
                <button
                  type="button"
                  className={ongletModaleClients === "occasionnel" ? "actif" : ""}
                  onClick={() => setOngletModaleClients("occasionnel")}
                >
                  <span className="icone-menu-modale"><Icone nom="passage" /></span>
                  Client de passage
                </button>
                {clientId && (
                  <button type="button" className="bouton-menu-danger" onClick={retirerClient}>
                    <span className="icone-menu-modale"><Icone nom="fermer" /></span>
                    Retirer « {clientTerme} »
                  </button>
                )}
              </nav>
              <div className="modale-corps">
                {ongletModaleClients === "reguliers" ? (
                  <>
                    <div className="barre-recherche-clients">
                      <input
                        className="champ-recherche"
                        placeholder="Nom ou téléphone… (↑ ↓ puis Entrée)"
                        value={clientRechercheReguliers}
                        onChange={(e) => setClientRechercheReguliers(e.target.value)}
                        onKeyDown={naviguerClients}
                        autoFocus
                      />
                      <span className="sous-info nowrap">
                        {clientsFiltres.length} client{clientsFiltres.length > 1 ? "s" : ""}
                      </span>
                      <button
                        type="button"
                        className="bouton-primaire nowrap"
                        onClick={() => {
                          setNouveauRegulierOuvert(!nouveauRegulierOuvert);
                          setNouveauClientNom("");
                          setNouveauClientTelephone("");
                          setNouveauClientAdresse("");
                          setErreurModaleClients(null);
                        }}
                      >
                        {nouveauRegulierOuvert ? "Fermer" : "+ Nouveau client régulier"}
                      </button>
                    </div>
                    {nouveauRegulierOuvert && (
                      <div className="creation-client-rapide">
                        <div className="champs-client-occasionnel">
                          <input
                            placeholder="Nom complet"
                            value={nouveauClientNom}
                            onChange={(e) => setNouveauClientNom(e.target.value)}
                            autoFocus
                          />
                          <div className="champ-telephone-avec-aide">
                            <input
                              type="tel"
                              placeholder="+2250712345678"
                              value={nouveauClientTelephone}
                              onChange={(e) => setNouveauClientTelephone(normaliserTelephone(e.target.value))}
                            />
                            <span className="aide-format-telephone">Indicatif + numéro, ex. 2250712345678</span>
                          </div>
                          <input
                            placeholder="Adresse"
                            value={nouveauClientAdresse}
                            onChange={(e) => setNouveauClientAdresse(e.target.value)}
                          />
                        </div>
                        {erreurModaleClients && <div className="message-erreur">{erreurModaleClients}</div>}
                        <div className="creation-client-actions">
                          <button type="button" onClick={() => confirmerCreationClient(true)}>
                            Créer et sélectionner
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="catalogue-caisse catalogue-clients-reguliers">
                      <table className="tableau-catalogue">
                        <thead>
                          <tr>
                            <th>N°</th>
                            <th className="entete-triable" onClick={() => setTriClients(triClients === "nom" ? "frequence" : "nom")}>
                              Nom {triClients === "nom" ? "▲" : ""}
                            </th>
                            <th>Téléphone</th>
                            <th>Adresse</th>
                            <th>Dernier achat</th>
                            <th
                              className="entete-triable"
                              onClick={() => setTriClients(triClients === "credit" ? "frequence" : "credit")}
                            >
                              Crédit en cours {triClients === "credit" ? "▼" : ""}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {clientsFiltres.map((c, index) => {
                            const info = infosClients[c.id];
                            const solde = info?.solde ?? 0;
                            const classes = [
                              c.id === clientId ? "ligne-selectionnee" : "",
                              index === indexSurbrillance ? "ligne-surbrillance" : "",
                            ]
                              .filter(Boolean)
                              .join(" ");
                            return (
                              <tr
                                key={c.id}
                                className={classes || undefined}
                                onClick={() => choisirClient(c)}
                                onMouseEnter={() => setIndexSurbrillance(index)}
                              >
                                <td data-label="N°">{index + 1}</td>
                                <td data-label="Nom" title={c.nom}>
                                  {c.nom}
                                </td>
                                <td data-label="Téléphone">{c.telephone || ""}</td>
                                <td data-label="Adresse" title={c.adresse || undefined}>
                                  {c.adresse || ""}
                                </td>
                                <td
                                  data-label="Dernier achat"
                                  title={info?.nombreAchats ? `${info.nombreAchats} achat(s)` : undefined}
                                >
                                  {info?.dernierAchat ? depuisLe(info.dernierAchat) : "—"}
                                </td>
                                <td data-label="Crédit en cours" className="nowrap">
                                  {solde > 0 ? (
                                    <span className={info?.enRetard ? "badge-credit-retard" : "badge-credit"}>
                                      {info?.enRetard && <Icone nom="attention" />}
                                      {formaterMontant(solde)} {devise}
                                      {info?.enRetard ? " · en retard" : ""}
                                    </span>
                                  ) : (
                                    ""
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                          {clientsFiltres.length === 0 && (
                            <tr>
                              <td colSpan={6} className="liste-vide">
                                {clients.length === 0 ? "Aucun client régulier enregistré." : "Aucun client ne correspond."}
                              </td>
                            </tr>
                          )}
                          {clientsFiltres.length > 0 &&
                            Array.from({ length: Math.max(0, 10 - clientsFiltres.length) }).map((_, i) => (
                              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                                <td>&nbsp;</td>
                                <td>&nbsp;</td>
                                <td>&nbsp;</td>
                                <td>&nbsp;</td>
                                <td>&nbsp;</td>
                                <td>&nbsp;</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="creation-client-rapide">
                    <div className="champs-client-occasionnel">
                      <input
                        placeholder="Nom complet"
                        value={nouveauClientNom}
                        onChange={(e) => setNouveauClientNom(e.target.value)}
                        autoFocus
                      />
                      <div className="champ-telephone-avec-aide">
                        <input
                          type="tel"
                          placeholder="+2250712345678"
                          value={nouveauClientTelephone}
                          onChange={(e) => setNouveauClientTelephone(normaliserTelephone(e.target.value))}
                        />
                        <span className="aide-format-telephone">Indicatif + numéro, ex. 2250712345678</span>
                      </div>
                      <input
                        placeholder="Adresse"
                        value={nouveauClientAdresse}
                        onChange={(e) => setNouveauClientAdresse(e.target.value)}
                      />
                    </div>
                    {erreurModaleClients && <div className="message-erreur">{erreurModaleClients}</div>}
                    <div className="creation-client-actions">
                      <button type="button" onClick={() => confirmerCreationClient(false)}>
                        Ajouter et sélectionner
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="colonne-panier">
        <div className="panier-scrollable">
        <table className="tableau-panier">
          <thead>
            <tr>
              <th>N°</th>
              <th>Référence</th>
              <th>Désignation</th>
              <th>Qté</th>
              <th>Prix de vente</th>
              <th>Sous-total</th>
              <th className="colonne-supprimer" />
            </tr>
          </thead>
          <tbody>
            {[...lignesCalculees].reverse().map((l, index) => (
              <tr key={l.varianteId}>
                <td>{index + 1}</td>
                <td>{l.reference || ""}</td>
                <td>
                  <Vignette src={vignettes.get(l.varianteId) ?? ""} taille={24} />
                  {l.produitNom}{" "}
                  {l.enDestockage && <span className="badge-destockage">Déstockage</span>}
                </td>
                <td>
                  <input
                    className="champ-quantite"
                    type="number"
                    min={0.01}
                    step="any"
                    value={l.quantite === 0 ? "" : l.quantite}
                    onChange={(e) => modifierLigne(l.varianteId, { quantite: Number(e.target.value) })}
                  />
                </td>
                <td>
                  <ChampMontant
                    className={l.sousPrixAchat ? "champ-invalide" : undefined}
                    value={String(l.prixUnitaire)}
                    disabled={!peutModifierPrix}
                    title={peutModifierPrix ? undefined : "Votre rôle ne permet pas de modifier les prix."}
                    onChange={(valeur) => modifierLigne(l.varianteId, { prixUnitaire: Number(valeur) || 0 })}
                  />
                </td>
                <td>
                  {formaterMontant(l.sousTotal)}
                  {l.sousPrixAchat && (
                    <span className="badge-rupture" title="Sous le prix d'achat">
                      <Icone nom="attention" />
                    </span>
                  )}
                </td>
                <td className="colonne-supprimer">
                  <button
                    type="button"
                    className="lien-icone lien-icone-danger"
                    title="Retirer du panier"
                    onClick={() => retirerLigne(l.varianteId)}
                  >
                    <Icone nom="fermer" />
                  </button>
                </td>
              </tr>
            ))}
            {/* Lignes vides pour que le tableau soit déjà tracé (grille visible,
                au moins 10 lignes) même quand le panier est vide ou peu rempli. */}
            {Array.from({ length: Math.max(0, 10 - lignesCalculees.length) }).map((_, i) => (
              <tr key={`vide-${i}`} className="ligne-groupe-vide">
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td className="colonne-supprimer">&nbsp;</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}
