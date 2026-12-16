import { contextBridge, ipcRenderer } from "electron";

// Aucun accès Node direct au renderer (contextIsolation) : seule cette
// surface explicite est exposée via window.api.
contextBridge.exposeInMainWorld("api", {
  auth: {
    connexion: (username: string, password: string) =>
      ipcRenderer.invoke("auth:connexion", username, password),
    inscription: (params: { boutiqueNom: string; username: string; password: string; email: string }) =>
      ipcRenderer.invoke("auth:inscription", params),
    verifierAccesAdmin: (username: string, password: string) =>
      ipcRenderer.invoke("auth:verifierAccesAdmin", username, password),
    verifierRevocationAdmin: () => ipcRenderer.invoke("auth:verifierRevocationAdmin"),
    session: () => ipcRenderer.invoke("auth:session"),
    deconnexion: () => ipcRenderer.invoke("auth:deconnexion"),
    rafraichirPermissions: (session: unknown) => ipcRenderer.invoke("auth:rafraichirPermissions", session),
    demanderReinitialisationMotDePasse: (email: string) =>
      ipcRenderer.invoke("auth:demanderReinitialisationMotDePasse", email),
    reinitialiserMotDePasse: (email: string, code: string, nouveauMotDePasse: string) =>
      ipcRenderer.invoke("auth:reinitialiserMotDePasse", email, code, nouveauMotDePasse),
    reinitialiserMotDePasseAdmin: (
      usernameAdmin: string,
      passwordAdmin: string,
      usernameCible: string,
      nouveauMotDePasse: string,
      doitChanger?: boolean,
    ) =>
      ipcRenderer.invoke(
        "auth:reinitialiserMotDePasseAdmin",
        usernameAdmin,
        passwordAdmin,
        usernameCible,
        nouveauMotDePasse,
        doitChanger,
      ),
    listerPatrons: (usernameAdmin: string, passwordAdmin: string) =>
      ipcRenderer.invoke("auth:listerPatrons", usernameAdmin, passwordAdmin),
    etatConnexionAdmin: () => ipcRenderer.invoke("auth:etatConnexionAdmin"),
    etatPosteConnexion: () => ipcRenderer.invoke("auth:etatPosteConnexion"),
    connexionAdmin: (username: string, password: string) => ipcRenderer.invoke("auth:connexionAdmin", username, password),
    validerCodeAdmin: (username: string, password: string, jetonEtape: string, code: string) =>
      ipcRenderer.invoke("auth:validerCodeAdmin", username, password, jetonEtape, code),
    connexionAdminParLaissezPasser: (code: string, username: string, password: string) =>
      ipcRenderer.invoke("auth:connexionAdminParLaissezPasser", code, username, password),
    signalerLaissezPasser: () => ipcRenderer.invoke("auth:signalerLaissezPasser"),
    genererLaissezPasser: (username: string, password: string, dureeJours: number | null) =>
      ipcRenderer.invoke("auth:genererLaissezPasser", username, password, dureeJours),
    listerLaissezPasser: (username: string, password: string) =>
      ipcRenderer.invoke("auth:listerLaissezPasser", username, password),
    revoquerLaissezPasser: (username: string, password: string, id: string) =>
      ipcRenderer.invoke("auth:revoquerLaissezPasser", username, password, id),
    listerComptesAdmin: (usernameAdmin: string, passwordAdmin: string) =>
      ipcRenderer.invoke("auth:listerComptesAdmin", usernameAdmin, passwordAdmin),
    reinitialisationsARefaire: () => ipcRenderer.invoke("auth:reinitialisationsARefaire"),
    changerMotDePasse: (session: unknown, nouveau: string, ancien?: string) =>
      ipcRenderer.invoke("auth:changerMotDePasse", session, nouveau, ancien),
  },
  abonnement: {
    etat: (boutiqueId: string) => ipcRenderer.invoke("abonnement:etat", boutiqueId),
    activerParCode: (boutiqueId: string, code: string) => ipcRenderer.invoke("abonnement:activerParCode", boutiqueId, code),
    lireCode: (code: string) => ipcRenderer.invoke("abonnement:lireCode", code),
  },
  admin: {
    boutiqueLocale: () => ipcRenderer.invoke("admin:boutiqueLocale"),
    abonnementEnAttente: () => ipcRenderer.invoke("admin:abonnementEnAttente"),
    detailAbonnement: (username: string, password: string, boutiqueId: string, action?: string, params?: unknown) =>
      ipcRenderer.invoke("admin:detailAbonnement", username, password, boutiqueId, action, params),
    etatReseau: (username: string, password: string, boutiqueId: string, action?: string) =>
      ipcRenderer.invoke("admin:etatReseau", username, password, boutiqueId, action),
    soumettreAbonnement: (
      username: string,
      password: string,
      boutiqueId: string,
      boutiqueNom: string,
      champs: {
        formule?: string;
        dateExpirationAbonnement?: string | null;
        synchroAutorisee?: boolean;
        reseauAutorise?: boolean;
        appliMobileAutorisee?: boolean;
        essaiFin?: string | null;
        essaiFormule?: string;
        optionCle?: "en_ligne" | "reseau" | "mobile";
        optionFin?: string | null;
        optionSuit?: boolean;
        optionRetirer?: boolean;
        optionNature?: "paiement" | "offert";
        optionMontant?: number;
        optionMode?: string;
        optionReference?: string;
        optionEnLigneOfferte?: boolean;
      },
    ) => ipcRenderer.invoke("admin:soumettreAbonnement", username, password, boutiqueId, boutiqueNom, champs),
    creerBoutiqueLocale: (params: unknown) => ipcRenderer.invoke("admin:creerBoutiqueLocale", params),
    creerBoutiqueEnLigne: (usernameAdmin: string, passwordAdmin: string, params: unknown) =>
      ipcRenderer.invoke("admin:creerBoutiqueEnLigne", usernameAdmin, passwordAdmin, params),
    identifiantDisponible: (usernameAdmin: string, passwordAdmin: string, identifiant: string) =>
      ipcRenderer.invoke("admin:identifiantDisponible", usernameAdmin, passwordAdmin, identifiant),
    boutiqueLocaleEnAttente: () => ipcRenderer.invoke("admin:boutiqueLocaleEnAttente"),
    activerEnLigne: (usernameAdmin: string, passwordAdmin: string, patronPassword: string, session: unknown) =>
      ipcRenderer.invoke("admin:activerEnLigne", usernameAdmin, passwordAdmin, patronPassword, session),
  },
  catalogue: {
    rechercherVariantes: (boutiqueId: string, terme: string) =>
      ipcRenderer.invoke("catalogue:rechercherVariantes", boutiqueId, terme),
    listerVariantesActives: (boutiqueId: string) => ipcRenderer.invoke("catalogue:listerVariantesActives", boutiqueId),
    listerVariantesCatalogue: (boutiqueId: string, depotId?: string) =>
      ipcRenderer.invoke("catalogue:listerVariantesCatalogue", boutiqueId, depotId),
    listerDepots: (boutiqueId: string) => ipcRenderer.invoke("catalogue:listerDepots", boutiqueId),
    listerClients: (boutiqueId: string) => ipcRenderer.invoke("catalogue:listerClients", boutiqueId),
    obtenirStock: (varianteId: string, depotId: string) =>
      ipcRenderer.invoke("catalogue:obtenirStock", varianteId, depotId),
  },
  ventes: {
    creer: (params: unknown) => ipcRenderer.invoke("ventes:creer", params),
    lister: (
      boutiqueId: string,
      depotId?: string,
      statut?: string,
      terme?: string,
      limite?: number,
      clientId?: string,
    ) => ipcRenderer.invoke("ventes:lister", boutiqueId, depotId, statut, terme, limite, clientId),
    obtenir: (id: string) => ipcRenderer.invoke("ventes:obtenir", id),
    annuler: (id: string, utilisateurId: string | null) =>
      ipcRenderer.invoke("ventes:annuler", id, utilisateurId),
    listerParProduit: (produitId: string, limite?: number) =>
      ipcRenderer.invoke("ventes:listerParProduit", produitId, limite),
  },
  produits: {
    lister: (boutiqueId: string, terme?: string) => ipcRenderer.invoke("produits:lister", boutiqueId, terme),
    obtenir: (id: string) => ipcRenderer.invoke("produits:obtenir", id),
    creer: (params: unknown) => ipcRenderer.invoke("produits:creer", params),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("produits:modifier", id, champs),
    supprimer: (id: string) => ipcRenderer.invoke("produits:supprimer", id),
    definirPhoto: (id: string, photo: unknown) => ipcRenderer.invoke("produits:definirPhoto", id, photo),
    usagesCatalogue: (boutiqueId: string) => ipcRenderer.invoke("produits:usagesCatalogue", boutiqueId),
    attribuerReferencesManquantes: (boutiqueId: string) =>
      ipcRenderer.invoke("produits:attribuerReferencesManquantes", boutiqueId),
    prochaineReference: (boutiqueId: string) => ipcRenderer.invoke("produits:prochaineReference", boutiqueId),
  },
  variantes: {
    creer: (params: unknown) => ipcRenderer.invoke("variantes:creer", params),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("variantes:modifier", id, champs),
    definirPhoto: (id: string, photo: unknown) => ipcRenderer.invoke("variantes:definirPhoto", id, photo),
  },
  categories: {
    lister: (boutiqueId: string) => ipcRenderer.invoke("categories:lister", boutiqueId),
    listerDetail: (boutiqueId: string) => ipcRenderer.invoke("categories:listerDetail", boutiqueId),
    articles: (categorieId: string) => ipcRenderer.invoke("categories:articles", categorieId),
    articlesBoutique: (boutiqueId: string) => ipcRenderer.invoke("categories:articlesBoutique", boutiqueId),
    creer: (boutiqueId: string, nom: string) => ipcRenderer.invoke("categories:creer", boutiqueId, nom),
    modifier: (id: string, nom: string) => ipcRenderer.invoke("categories:modifier", id, nom),
    supprimer: (id: string, remplacementId?: string | null) =>
      ipcRenderer.invoke("categories:supprimer", id, remplacementId),
  },
  unites: {
    lister: (boutiqueId: string) => ipcRenderer.invoke("unites:lister", boutiqueId),
    creer: (boutiqueId: string, nom: string, abreviation?: string) =>
      ipcRenderer.invoke("unites:creer", boutiqueId, nom, abreviation),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("unites:modifier", id, champs),
    supprimer: (id: string) => ipcRenderer.invoke("unites:supprimer", id),
  },
  attributs: {
    lister: (boutiqueId: string) => ipcRenderer.invoke("attributs:lister", boutiqueId),
    creer: (boutiqueId: string, nom: string) => ipcRenderer.invoke("attributs:creer", boutiqueId, nom),
    modifier: (id: string, nom: string) => ipcRenderer.invoke("attributs:modifier", id, nom),
    supprimer: (id: string) => ipcRenderer.invoke("attributs:supprimer", id),
    listerValeurs: (attributId: string) => ipcRenderer.invoke("attributs:listerValeurs", attributId),
    creerValeur: (attributId: string, valeur: string) =>
      ipcRenderer.invoke("attributs:creerValeur", attributId, valeur),
    modifierValeur: (id: string, valeur: string) => ipcRenderer.invoke("attributs:modifierValeur", id, valeur),
    supprimerValeur: (id: string) => ipcRenderer.invoke("attributs:supprimerValeur", id),
  },
  depots: {
    lister: (boutiqueId: string) => ipcRenderer.invoke("depots:lister", boutiqueId),
    creer: (boutiqueId: string, nom: string, adresse?: string) =>
      ipcRenderer.invoke("depots:creer", boutiqueId, nom, adresse),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("depots:modifier", id, champs),
    supprimer: (id: string) => ipcRenderer.invoke("depots:supprimer", id),
    transfererTout: (sourceId: string, destinationId: string, utilisateurId: string | null) =>
      ipcRenderer.invoke("depots:transfererTout", sourceId, destinationId, utilisateurId),
    supprimesAvecStock: (boutiqueId: string) => ipcRenderer.invoke("depots:supprimesAvecStock", boutiqueId),
  },
  stock: {
    lister: (boutiqueId: string, depotId?: string, terme?: string) =>
      ipcRenderer.invoke("stock:lister", boutiqueId, depotId, terme),
    obtenirLigne: (id: string) => ipcRenderer.invoke("stock:obtenirLigne", id),
  },
  mouvements: {
    lister: (boutiqueId: string, depotId?: string, limite?: number | null, depuis?: string | null, jusqua?: string | null) =>
      ipcRenderer.invoke("mouvements:lister", boutiqueId, depotId, limite, depuis, jusqua),
    creerGroupe: (params: unknown) => ipcRenderer.invoke("mouvements:creerGroupe", params),
    listerParProduit: (produitId: string, limite?: number) =>
      ipcRenderer.invoke("mouvements:listerParProduit", produitId, limite),
    creer: (params: unknown) => ipcRenderer.invoke("mouvements:creer", params),
    creerEntreeProduction: (params: unknown) => ipcRenderer.invoke("mouvements:creerEntreeProduction", params),
  },
  sauvegarde: {
    etat: () => ipcRenderer.invoke("sauvegarde:etat"),
    lister: (dossier?: string | null) => ipcRenderer.invoke("sauvegarde:lister", dossier),
    ouvrirDossier: (dossier: string) => ipcRenderer.invoke("sauvegarde:ouvrirDossier", dossier),
    configurer: (params: unknown) => ipcRenderer.invoke("sauvegarde:configurer", params),
    modifierReglages: (params: unknown) => ipcRenderer.invoke("sauvegarde:modifierReglages", params),
    changerMotDePasse: (motDePasse: string) => ipcRenderer.invoke("sauvegarde:changerMotDePasse", motDePasse),
    desactiver: () => ipcRenderer.invoke("sauvegarde:desactiver"),
    maintenant: () => ipcRenderer.invoke("sauvegarde:maintenant"),
    choisirDossier: () => ipcRenderer.invoke("sauvegarde:choisirDossier"),
    choisirFichier: () => ipcRenderer.invoke("sauvegarde:choisirFichier"),
    restaurer: (fichier: string, motDePasse: string) => ipcRenderer.invoke("sauvegarde:restaurer", fichier, motDePasse),
    aUneCleSecours: (fichier: string) => ipcRenderer.invoke("sauvegarde:aUneCleSecours", fichier),
    restaurerAvecSecours: (fichier: string, username: string, password: string) =>
      ipcRenderer.invoke("sauvegarde:restaurerAvecSecours", fichier, username, password),
  },
  reseau: {
    etat: () => ipcRenderer.invoke("reseau:etat"),
    devenirPrincipal: (params: unknown) => ipcRenderer.invoke("reseau:devenirPrincipal", params),
    quitterPrincipal: () => ipcRenderer.invoke("reseau:quitterPrincipal"),
    nouveauCode: () => ipcRenderer.invoke("reseau:nouveauCode"),
    annulerCode: () => ipcRenderer.invoke("reseau:annulerCode"),
    mettreEnPause: () => ipcRenderer.invoke("reseau:mettreEnPause"),
    reprendre: () => ipcRenderer.invoke("reseau:reprendre"),
    redemarrer: () => ipcRenderer.invoke("reseau:redemarrer"),
    debrancher: (appareilId: string) => ipcRenderer.invoke("reseau:debrancher", appareilId),
    rechercher: () => ipcRenderer.invoke("reseau:rechercher"),
    seBrancher: (params: unknown) => ipcRenderer.invoke("reseau:seBrancher", params),
    seDebrancher: () => ipcRenderer.invoke("reseau:seDebrancher"),
    rejoindreAvantConnexion: (params: { adresse: string; code: string; nomAppareil?: string }) =>
      ipcRenderer.invoke("reseau:rejoindreAvantConnexion", params),
    synchroniser: () => ipcRenderer.invoke("reseau:synchroniser"),
  },
  recettes: {
    obtenir: (varianteId: string) => ipcRenderer.invoke("recettes:obtenir", varianteId),
    lister: (boutiqueId: string) => ipcRenderer.invoke("recettes:lister", boutiqueId),
    enregistrer: (params: unknown) => ipcRenderer.invoke("recettes:enregistrer", params),
    supprimer: (varianteId: string) => ipcRenderer.invoke("recettes:supprimer", varianteId),
  },
  entreesStock: {
    achatRapide: (params: unknown) => ipcRenderer.invoke("entreesStock:achatRapide", params),
    ouverture: (params: unknown) => ipcRenderer.invoke("entreesStock:ouverture", params),
    fabrication: (params: unknown) => ipcRenderer.invoke("entreesStock:fabrication", params),
    don: (params: unknown) => ipcRenderer.invoke("entreesStock:don", params),
    articlesSansStock: (boutiqueId: string, depotId?: string) =>
      ipcRenderer.invoke("entreesStock:articlesSansStock", boutiqueId, depotId),
  },
  destockages: {
    lister: (boutiqueId: string) => ipcRenderer.invoke("destockages:lister", boutiqueId),
    demarrer: (params: unknown) => ipcRenderer.invoke("destockages:demarrer", params),
    arreter: (id: string) => ipcRenderer.invoke("destockages:arreter", id),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("destockages:modifier", id, champs),
    demarrerOperation: (params: unknown) => ipcRenderer.invoke("destockages:demarrerOperation", params),
    arreterOperation: (id: string) => ipcRenderer.invoke("destockages:arreterOperation", id),
  },
  detaillages: {
    operer: (params: unknown) => ipcRenderer.invoke("detaillages:operer", params),
    annuler: (id: string, utilisateurId: string | null) => ipcRenderer.invoke("detaillages:annuler", id, utilisateurId),
    lister: (boutiqueId: string) => ipcRenderer.invoke("detaillages:lister", boutiqueId),
    variantes: (boutiqueId: string) => ipcRenderer.invoke("detaillages:variantes", boutiqueId),
    articles: (boutiqueId: string, depotId?: string) => ipcRenderer.invoke("detaillages:articles", boutiqueId, depotId),
    grosDisponible: (varianteDetailId: string, depotId: string) =>
      ipcRenderer.invoke("detaillages:grosDisponible", varianteDetailId, depotId),
    infoDetail: (varianteId: string) => ipcRenderer.invoke("variantes:infoDetail", varianteId),
    definirDetail: (varianteGrosId: string, varianteDetailId: string | null, quantite: number | null) =>
      ipcRenderer.invoke("variantes:definirDetail", varianteGrosId, varianteDetailId, quantite),
    creerDetail: (params: unknown) => ipcRenderer.invoke("variantes:creerDetail", params),
  },
  pertes: {
    declarer: (params: unknown) => ipcRenderer.invoke("pertes:declarer", params),
    declarerGroupe: (params: unknown) => ipcRenderer.invoke("pertes:declarerGroupe", params),
    annuler: (id: string, utilisateurId: string | null) => ipcRenderer.invoke("pertes:annuler", id, utilisateurId),
    lister: (boutiqueId: string, debut?: string, fin?: string) =>
      ipcRenderer.invoke("pertes:lister", boutiqueId, debut, fin),
  },
  transferts: {
    creer: (params: unknown) => ipcRenderer.invoke("transferts:creer", params),
    lister: (boutiqueId: string, limite?: number | null, depuis?: string | null, jusqua?: string | null) =>
      ipcRenderer.invoke("transferts:lister", boutiqueId, limite, depuis, jusqua),
    creerGroupe: (params: unknown) => ipcRenderer.invoke("transferts:creerGroupe", params),
  },
  inventaires: {
    lister: (boutiqueId: string) => ipcRenderer.invoke("inventaires:lister", boutiqueId),
    demarrer: (boutiqueId: string, depotId: string, utilisateurId: string | null, aZero?: boolean) =>
      ipcRenderer.invoke("inventaires:demarrer", boutiqueId, depotId, utilisateurId, aZero),
    ajouterLigne: (inventaireId: string, varianteId: string, qtePhysique?: number) =>
      ipcRenderer.invoke("inventaires:ajouterLigne", inventaireId, varianteId, qtePhysique),
    obtenir: (id: string) => ipcRenderer.invoke("inventaires:obtenir", id),
    validerLigne: (id: string, qtePhysique: number) => ipcRenderer.invoke("inventaires:validerLigne", id, qtePhysique),
    valider: (id: string, utilisateurId: string | null) =>
      ipcRenderer.invoke("inventaires:valider", id, utilisateurId),
  },
  fournisseurs: {
    lister: (boutiqueId: string) => ipcRenderer.invoke("fournisseurs:lister", boutiqueId),
    creer: (boutiqueId: string, nom: string, telephone?: string, adresse?: string, contact?: string) =>
      ipcRenderer.invoke("fournisseurs:creer", boutiqueId, nom, telephone, adresse, contact),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("fournisseurs:modifier", id, champs),
    supprimer: (id: string) => ipcRenderer.invoke("fournisseurs:supprimer", id),
    derniers: (boutiqueId: string, varianteIds: string[]) =>
      ipcRenderer.invoke("fournisseurs:derniers", boutiqueId, varianteIds),
  },
  commandes: {
    lister: (boutiqueId: string, fournisseurId?: string, statut?: string, terme?: string) =>
      ipcRenderer.invoke("commandes:lister", boutiqueId, fournisseurId, statut, terme),
    obtenir: (id: string) => ipcRenderer.invoke("commandes:obtenir", id),
    creer: (params: unknown) => ipcRenderer.invoke("commandes:creer", params),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("commandes:modifier", id, champs),
    receptionner: (params: unknown) => ipcRenderer.invoke("commandes:receptionner", params),
    listerReceptions: (commandeId: string) => ipcRenderer.invoke("commandes:listerReceptions", commandeId),
    annulerReception: (receptionId: string, utilisateurId: string | null) =>
      ipcRenderer.invoke("commandes:annulerReception", receptionId, utilisateurId),
    retournerAuFournisseur: (params: unknown) => ipcRenderer.invoke("commandes:retournerAuFournisseur", params),
    historiqueReceptions: (boutiqueId: string, fournisseurId?: string, terme?: string) =>
      ipcRenderer.invoke("commandes:historiqueReceptions", boutiqueId, fournisseurId, terme),
    historique: (boutiqueId: string) => ipcRenderer.invoke("commandes:historique", boutiqueId),
    suivi: (commandeId: string) => ipcRenderer.invoke("commandes:suivi", commandeId),
  },
  dettes: {
    echeancier: (detteId: string) => ipcRenderer.invoke("dettes:echeancier", detteId),
    rembourseDepuis: (boutiqueId: string, depuis: string) => ipcRenderer.invoke("dettes:rembourseDepuis", boutiqueId, depuis),
    planifier: (detteId: string, tranches: unknown) => ipcRenderer.invoke("dettes:planifier", detteId, tranches),
    annulerPaiement: (paiementId: string, utilisateurId: string | null, motif?: string) =>
      ipcRenderer.invoke("dettes:annulerPaiement", paiementId, utilisateurId, motif),
    lister: (boutiqueId: string, fournisseurId?: string, statut?: string) =>
      ipcRenderer.invoke("dettes:lister", boutiqueId, fournisseurId, statut),
    payer: (id: string, montant: number, mode?: string, depotId?: string | null, utilisateurId?: string | null) =>
      ipcRenderer.invoke("dettes:payer", id, montant, mode, depotId, utilisateurId),
    listerPaiements: (detteId: string) => ipcRenderer.invoke("dettes:listerPaiements", detteId),
  },
  commandesClient: {
    lister: (boutiqueId: string) => ipcRenderer.invoke("commandesClient:lister", boutiqueId),
    obtenir: (id: string) => ipcRenderer.invoke("commandesClient:obtenir", id),
    creer: (params: unknown) => ipcRenderer.invoke("commandesClient:creer", params),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("commandesClient:modifier", id, champs),
    marquerPrete: (id: string, prete: boolean) => ipcRenderer.invoke("commandesClient:marquerPrete", id, prete),
    annuler: (id: string) => ipcRenderer.invoke("commandesClient:annuler", id),
    verserAvance: (id: string, op: unknown) => ipcRenderer.invoke("commandesClient:verserAvance", id, op),
    livrer: (params: unknown) => ipcRenderer.invoke("commandesClient:livrer", params),
    reservations: (boutiqueId: string, depotId?: string) =>
      ipcRenderer.invoke("commandesClient:reservations", boutiqueId, depotId),
  },
  comptesTiers: {
    releveClient: (clientId: string) => ipcRenderer.invoke("comptesTiers:releveClient", clientId),
    releveFournisseur: (fournisseurId: string) => ipcRenderer.invoke("comptesTiers:releveFournisseur", fournisseurId),
    resumesClients: (boutiqueId: string, depuis: string) => ipcRenderer.invoke("comptesTiers:resumesClients", boutiqueId, depuis),
    resumesFournisseurs: (boutiqueId: string, depuis: string) =>
      ipcRenderer.invoke("comptesTiers:resumesFournisseurs", boutiqueId, depuis),
    compteClient: (clientId: string) => ipcRenderer.invoke("comptesTiers:compteClient", clientId),
    soldesClients: (boutiqueId: string) => ipcRenderer.invoke("comptesTiers:soldesClients", boutiqueId),
    deposerClient: (clientId: string, op: unknown) => ipcRenderer.invoke("comptesTiers:deposerClient", clientId, op),
    rendreClient: (clientId: string, op: unknown) => ipcRenderer.invoke("comptesTiers:rendreClient", clientId, op),
    compteFournisseur: (fournisseurId: string) => ipcRenderer.invoke("comptesTiers:compteFournisseur", fournisseurId),
    soldesFournisseurs: (boutiqueId: string) => ipcRenderer.invoke("comptesTiers:soldesFournisseurs", boutiqueId),
    verserAvance: (fournisseurId: string, op: unknown) =>
      ipcRenderer.invoke("comptesTiers:verserAvance", fournisseurId, op),
    remboursementFournisseur: (fournisseurId: string, op: unknown) =>
      ipcRenderer.invoke("comptesTiers:remboursementFournisseur", fournisseurId, op),
  },
  clients: {
    lister: (boutiqueId: string, terme?: string) => ipcRenderer.invoke("clients:lister", boutiqueId, terme),
    obtenir: (id: string) => ipcRenderer.invoke("clients:obtenir", id),
    creer: (boutiqueId: string, nom: string, telephone?: string, adresse?: string, estPermanent?: boolean) =>
      ipcRenderer.invoke("clients:creer", boutiqueId, nom, telephone, adresse, estPermanent),
    modifier: (id: string, champs: unknown) => ipcRenderer.invoke("clients:modifier", id, champs),
    supprimer: (id: string) => ipcRenderer.invoke("clients:supprimer", id),
  },
  credits: {
    lister: (boutiqueId: string, clientId?: string, statut?: string) =>
      ipcRenderer.invoke("credits:lister", boutiqueId, clientId, statut),
    obtenir: (id: string) => ipcRenderer.invoke("credits:obtenir", id),
    remboursements: (boutiqueId: string) => ipcRenderer.invoke("credits:remboursements", boutiqueId),
    echeancier: (creditId: string) => ipcRenderer.invoke("credits:echeancier", creditId),
    regleDepuis: (boutiqueId: string, depuis: string) => ipcRenderer.invoke("credits:regleDepuis", boutiqueId, depuis),
    planifier: (creditId: string, tranches: unknown) => ipcRenderer.invoke("credits:planifier", creditId, tranches),
    rembourser: (id: string, montant: number, mode?: string, depotId?: string | null, utilisateurId?: string | null) =>
      ipcRenderer.invoke("credits:rembourser", id, montant, mode, depotId, utilisateurId),
  },
  rapports: {
    plageDates: (periode?: string, dateDebut?: string, dateFin?: string) =>
      ipcRenderer.invoke("rapports:plageDates", periode, dateDebut, dateFin),
    syntheseVentes: (boutiqueId: string, debut: string, fin: string) =>
      ipcRenderer.invoke("rapports:syntheseVentes", boutiqueId, debut, fin),
    topProduits: (boutiqueId: string, debut: string, fin: string, limite?: number, ordre?: string) =>
      ipcRenderer.invoke("rapports:topProduits", boutiqueId, debut, fin, limite, ordre),
    valeurStock: (boutiqueId: string, depotId?: string) =>
      ipcRenderer.invoke("rapports:valeurStock", boutiqueId, depotId),
    produitsDormants: (boutiqueId: string, jours: number) =>
      ipcRenderer.invoke("rapports:produitsDormants", boutiqueId, jours),
    enregistrerReleveDormants: (boutiqueId: string) =>
      ipcRenderer.invoke("rapports:enregistrerReleveDormants", boutiqueId),
    relevesDormants: (boutiqueId: string) => ipcRenderer.invoke("rapports:relevesDormants", boutiqueId),
    sortiesDormance: (boutiqueId: string, seuil: number) =>
      ipcRenderer.invoke("rapports:sortiesDormance", boutiqueId, seuil),
    ventesParVendeur: (boutiqueId: string, debut: string, fin: string) =>
      ipcRenderer.invoke("rapports:ventesParVendeur", boutiqueId, debut, fin),
    ventesParCategorie: (boutiqueId: string, debut: string, fin: string) =>
      ipcRenderer.invoke("rapports:ventesParCategorie", boutiqueId, debut, fin),
    ventesParModePaiement: (boutiqueId: string, debut: string, fin: string) =>
      ipcRenderer.invoke("rapports:ventesParModePaiement", boutiqueId, debut, fin),
    ventesParJour: (boutiqueId: string, debut: string, fin: string) =>
      ipcRenderer.invoke("rapports:ventesParJour", boutiqueId, debut, fin),
    topClients: (boutiqueId: string, debut: string, fin: string, limite?: number) =>
      ipcRenderer.invoke("rapports:topClients", boutiqueId, debut, fin, limite),
    exporter: (
      titre: string,
      colonnes: unknown,
      lignes: unknown,
      format: string,
      cheminForce?: string,
    ) => ipcRenderer.invoke("rapports:exporter", titre, colonnes, lignes, format, cheminForce),
  },
  comptabilite: {
    planComptable: () => ipcRenderer.invoke("comptabilite:planComptable"),
    journal: (boutiqueId: string, debut: string, fin: string, journalCode?: string) =>
      ipcRenderer.invoke("comptabilite:journal", boutiqueId, debut, fin, journalCode),
    grandLivre: (boutiqueId: string, compte: string, debut: string, fin: string) =>
      ipcRenderer.invoke("comptabilite:grandLivre", boutiqueId, compte, debut, fin),
    balance: (boutiqueId: string, debut: string, fin: string) =>
      ipcRenderer.invoke("comptabilite:balance", boutiqueId, debut, fin),
    compteDeResultat: (boutiqueId: string, debut: string, fin: string) =>
      ipcRenderer.invoke("comptabilite:compteDeResultat", boutiqueId, debut, fin),
    bilan: (boutiqueId: string, dateFin: string) => ipcRenderer.invoke("comptabilite:bilan", boutiqueId, dateFin),
    journalOfficiel: (session: unknown, debut: string, fin: string, journalCode?: string) =>
      ipcRenderer.invoke("comptabilite:journalOfficiel", session, debut, fin, journalCode),
    grandLivreOfficiel: (session: unknown, compte: string, debut: string, fin: string) =>
      ipcRenderer.invoke("comptabilite:grandLivreOfficiel", session, compte, debut, fin),
    balanceOfficielle: (session: unknown, debut: string, fin: string) =>
      ipcRenderer.invoke("comptabilite:balanceOfficielle", session, debut, fin),
    compteDeResultatOfficiel: (session: unknown, debut: string, fin: string) =>
      ipcRenderer.invoke("comptabilite:compteDeResultatOfficiel", session, debut, fin),
    bilanOfficiel: (session: unknown, dateFin: string) =>
      ipcRenderer.invoke("comptabilite:bilanOfficiel", session, dateFin),
  },
  reglages: {
    obtenirBoutique: (boutiqueId: string) => ipcRenderer.invoke("reglages:obtenirBoutique", boutiqueId),
    modifierBoutique: (id: string, champs: unknown) => ipcRenderer.invoke("reglages:modifierBoutique", id, champs),
    obtenirLogoBoutique: (boutiqueId: string) => ipcRenderer.invoke("reglages:obtenirLogoBoutique", boutiqueId),
    definirLogoBoutique: (boutiqueId: string, logo: string) =>
      ipcRenderer.invoke("reglages:definirLogoBoutique", boutiqueId, logo),
    listerParametres: (boutiqueId: string) => ipcRenderer.invoke("reglages:listerParametres", boutiqueId),
    definirParametre: (boutiqueId: string, cle: string, valeur: string) =>
      ipcRenderer.invoke("reglages:definirParametre", boutiqueId, cle, valeur),
    supprimerParametre: (id: string) => ipcRenderer.invoke("reglages:supprimerParametre", id),
  },
  comptes: {
    listerRoles: (session: unknown) => ipcRenderer.invoke("comptes:listerRoles", session),
    modifierRole: (session: unknown, id: string, permissions: unknown) =>
      ipcRenderer.invoke("comptes:modifierRole", session, id, permissions),
    creerRole: (session: unknown, nom: string, permissions: unknown) =>
      ipcRenderer.invoke("comptes:creerRole", session, nom, permissions),
    renommerRole: (session: unknown, id: string, nom: string) =>
      ipcRenderer.invoke("comptes:renommerRole", session, id, nom),
    supprimerRole: (session: unknown, id: string) => ipcRenderer.invoke("comptes:supprimerRole", session, id),
    abonnementBoutique: (session: unknown) => ipcRenderer.invoke("comptes:abonnementBoutique", session),
    etatDemandeReseau: (session: unknown) => ipcRenderer.invoke("comptes:etatDemandeReseau", session),
    demanderActivationReseau: (session: unknown, note: string) =>
      ipcRenderer.invoke("comptes:demanderActivationReseau", session, note),
    declarerPaiementAbonnement: (session: unknown, declaration: unknown) =>
      ipcRenderer.invoke("comptes:declarerPaiementAbonnement", session, declaration),
    etatPaiementEnLigne: (session: unknown) => ipcRenderer.invoke("comptes:etatPaiementEnLigne", session),
    ouvrirPaiementEnLigne: (session: unknown, choix: unknown) =>
      ipcRenderer.invoke("comptes:ouvrirPaiementEnLigne", session, choix),
    statutPaiementEnLigne: (session: unknown, reference: string) =>
      ipcRenderer.invoke("comptes:statutPaiementEnLigne", session, reference),
    listerUtilisateurs: (session: unknown) => ipcRenderer.invoke("comptes:listerUtilisateurs", session),
    annuaire: (session: unknown) => ipcRenderer.invoke("comptes:annuaire", session),
    creerUtilisateur: (session: unknown, params: unknown) =>
      ipcRenderer.invoke("comptes:creerUtilisateur", session, params),
    modifierUtilisateur: (session: unknown, id: number, champs: unknown) =>
      ipcRenderer.invoke("comptes:modifierUtilisateur", session, id, champs),
    supprimerUtilisateur: (session: unknown, id: number) =>
      ipcRenderer.invoke("comptes:supprimerUtilisateur", session, id),
  },
  paiements: {
    initier: (params: unknown) => ipcRenderer.invoke("paiements:initier", params),
    obtenirTransaction: (paiementId: string) => ipcRenderer.invoke("paiements:obtenirTransaction", paiementId),
  },
  notifications: {
    lister: (boutiqueId: string, filtres?: unknown) => ipcRenderer.invoke("notifications:lister", boutiqueId, filtres),
    genererAlertesDestockage: (boutiqueId: string) => ipcRenderer.invoke("notifications:genererAlertesDestockage", boutiqueId),
    genererAlertesAbonnement: (boutiqueId: string) =>
      ipcRenderer.invoke("notifications:genererAlertesAbonnement", boutiqueId),
    genererAlertesDoublons: (boutiqueId: string) =>
      ipcRenderer.invoke("notifications:genererAlertesDoublons", boutiqueId),
    genererAlertesRupture: (boutiqueId: string) =>
      ipcRenderer.invoke("notifications:genererAlertesRupture", boutiqueId),
    compterNonLues: (boutiqueId: string, depotId?: string) =>
      ipcRenderer.invoke("notifications:compterNonLues", boutiqueId, depotId),
    marquerLues: (boutiqueId: string, depotId?: string) =>
      ipcRenderer.invoke("notifications:marquerLues", boutiqueId, depotId),
  },
  messages: {
    enregistrerRelanceCredit: (creditId: string, destinataire: string, message: string, utilisateurId: string | null) =>
      ipcRenderer.invoke("messages:enregistrerRelanceCredit", creditId, destinataire, message, utilisateurId),
    lister: (boutiqueId: string, filtres?: unknown) => ipcRenderer.invoke("messages:lister", boutiqueId, filtres),
    genererRappelsCredit: (boutiqueId: string) => ipcRenderer.invoke("messages:genererRappelsCredit", boutiqueId),
    genererTicketWhatsapp: (venteId: string) => ipcRenderer.invoke("messages:genererTicketWhatsapp", venteId),
    envoyer: (id: string, texte?: string, destinataire?: string) =>
      ipcRenderer.invoke("messages:envoyer", id, texte, destinataire),
    marquerTraite: (id: string) => ipcRenderer.invoke("messages:marquerTraite", id),
  },
  tresorerie: {
    journee: (boutiqueId: string, depotId: string | null, debut: string, fin: string) =>
      ipcRenderer.invoke("tresorerie:journee", boutiqueId, depotId, debut, fin),
    solde: (depotId: string, jusqua?: string) => ipcRenderer.invoke("tresorerie:solde", depotId, jusqua),
    listerMouvements: (depotId: string, limite?: number) =>
      ipcRenderer.invoke("tresorerie:listerMouvements", depotId, limite),
    listerDepenses: (depotId: string, limite?: number) =>
      ipcRenderer.invoke("tresorerie:listerDepenses", depotId, limite),
    enregistrerDepense: (
      depotId: string,
      categorie: string,
      montant: number,
      description?: string,
      utilisateurId?: string | null,
    ) => ipcRenderer.invoke("tresorerie:enregistrerDepense", depotId, categorie, montant, description, utilisateurId),
    effectuerRetrait: (depotId: string, montant: number, motif?: string, utilisateurId?: string | null) =>
      ipcRenderer.invoke("tresorerie:effectuerRetrait", depotId, montant, motif, utilisateurId),
    enregistrerApport: (depotId: string, montant: number, motif?: string, utilisateurId?: string | null) =>
      ipcRenderer.invoke("tresorerie:enregistrerApport", depotId, montant, motif, utilisateurId),
    ajusterCaisse: (depotId: string, montantSigne: number, motif: string, utilisateurId?: string | null) =>
      ipcRenderer.invoke("tresorerie:ajusterCaisse", depotId, montantSigne, motif, utilisateurId),
    soldeMobileMoneyDisponible: (boutiqueId: string, utilisateurSourceId: string, operateur: string) =>
      ipcRenderer.invoke("tresorerie:soldeMobileMoneyDisponible", boutiqueId, utilisateurSourceId, operateur),
    effectuerTransfert: (params: unknown) => ipcRenderer.invoke("tresorerie:effectuerTransfert", params),
    listerTransferts: (depotId: string, limite?: number) =>
      ipcRenderer.invoke("tresorerie:listerTransferts", depotId, limite),
    listerClotures: (depotId: string, limite?: number) =>
      ipcRenderer.invoke("tresorerie:listerClotures", depotId, limite),
    cloturer: (depotId: string, soldeCompte: number, utilisateurId?: string | null) =>
      ipcRenderer.invoke("tresorerie:cloturer", depotId, soldeCompte, utilisateurId),
  },
  sync: {
    executer: (session: unknown) => ipcRenderer.invoke("sync:executer", session),
    etat: () => ipcRenderer.invoke("sync:etat"),
    enAttente: (boutiqueId: string) => ipcRenderer.invoke("sync:enAttente", boutiqueId),
  },
  reinitialisation: {
    etat: (boutiqueId: string) => ipcRenderer.invoke("reinitialisation:etat", boutiqueId),
    reinitialiser: (session: unknown, niveau: string, motDePasse: string) =>
      ipcRenderer.invoke("reinitialisation:reinitialiser", session, niveau, motDePasse),
  },
  systeme: {
    /** Clic sur le popup système d'alerte de rupture : demande d'aller sur la page Notifications. */
    onNaviguerNotifications: (callback: () => void) => {
      const ecouteur = () => callback();
      ipcRenderer.on("navigation:notifications", ecouteur);
      return () => ipcRenderer.removeListener("navigation:notifications", ecouteur);
    },
    exporterPdf: (nomFichierDefaut: string) => ipcRenderer.invoke("systeme:exporterPdf", nomFichierDefaut),
    ouvrirExterne: (url: string) => ipcRenderer.invoke("systeme:ouvrirExterne", url),
    version: () => ipcRenderer.invoke("systeme:version"),
    urlAppliAndroid: () => ipcRenderer.invoke("systeme:urlAppliAndroid"),
    verifierMiseAJour: () => ipcRenderer.invoke("systeme:verifierMiseAJour"),
  },
});
