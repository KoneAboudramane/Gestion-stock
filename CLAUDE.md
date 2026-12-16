# Projet gestion_stock — Référence des modèles (à respecter par Claude Code)

Application de gestion de stock et de vente pour commerçants (Afrique de l'Ouest).
Backend **Django** (serveur, comptes, sauvegarde en ligne, espace admin) — **MySQL** en production (hébergement mutualisé o2switch), **PostgreSQL** possible sur VPS. Le code Django reste agnostique de la base (voir `DB_ENGINE` dans `config/settings.py`).
Client **Electron + React + SQLite** (appli locale, hors-ligne), qui se synchronise via une API.

## Règles impératives (ne pas s'en écarter)

1. **Chaque modèle hérite de `core.models.ModeleBase`** (sauf `comptes.Utilisateur` qui hérite de `AbstractUser`).
   `ModeleBase` fournit : `id` (UUID, clé primaire), `date_creation`, `date_modification`, `synchronise`, `date_synchronisation`.
   → Ne jamais redéfinir `id` en AutoField : les UUID sont indispensables à la synchronisation locale/serveur.
2. **`AUTH_USER_MODEL = "comptes.Utilisateur"`** dans settings.py. Toujours référencer l'utilisateur par `settings.AUTH_USER_MODEL` ou la chaîne `"comptes.Utilisateur"`.
3. **Références entre apps = chaînes `"app.Modele"`** (ex. `"comptes.Boutique"`), jamais d'import direct entre apps (évite les imports circulaires).
4. **Multi-tenant** : presque tout est rattaché à une `Boutique`. Toute requête doit filtrer par la boutique de l'utilisateur.
5. **Stock au niveau `Variante` + `Depot`**, jamais au niveau `Produit`. Un produit simple a une seule variante par défaut.
6. **Montants et quantités** : `DecimalField(max_digits=12, decimal_places=2)`. Jamais de FloatField pour l'argent.
7. Les labels d'app sont le nom du dossier : `core, comptes, catalogue, stock, ventes, achats, clients, fournisseurs, configuration, synchronisation`.

## Les 10 apps et leurs modèles

### core
- `ModeleBase` (abstrait) — hérité par tous. Champs : id (UUID), date_creation, date_modification, synchronise, date_synchronisation.

### comptes
- `Boutique` — entité centrale. nom, adresse, telephone, email, logo, devise (déf. "FCFA", affichée), pays (ISO, déf. "CI" ; fixe la **devise de l'abonnement** `devise_abonnement`, voir `comptes/pays.py` ; champ protégé de la synchro, réglé par l'admin), actif.
- `GrilleTarifaire` — devise (ISO, unique), prix mensuels formules et options. **Tarifs d'abonnement hors XOF** ; XOF reste dans `ReglagesPlateforme`, remises par durée communes. Pas de grille = pas de tarif ni de paiement en ligne pour cette devise.
- `Role` — boutique (FK), nom, permissions (JSON).
- `Utilisateur(AbstractUser)` — boutique (FK, null), role (FK, null), telephone.

### catalogue
- `Categorie` — boutique (FK), nom, categorie_parent (FK self → sous_categories).
- `Unite` — boutique (FK), nom, abreviation.
- `Produit` — boutique (FK), nom, categorie (FK), unite (FK), description, photo, vignette, photo_grande, actif. **Pas de prix ni de stock ici.** **Photos** : `vignette` (~3 Ko, listes et caisse) et `photo_grande` (~30 Ko, fiche) sont des data URL d'image déjà réduite par l'appareil (`src/lib/photo.ts`), en texte : elles voyagent comme les autres champs (synchro, réseau local, sauvegarde) ; contrôle commun `core/images.py`. Le champ fichier `photo` reste inutilisé.
- `Attribut` — boutique (FK), nom (ex. Taille, Couleur).
- `ValeurAttribut` — attribut (FK → valeurs), valeur (ex. M, Rouge).
- `Variante` — produit (FK → variantes), reference (SKU), code_barres, **prix_achat**, **prix_vente**, seuil_alerte, photo, vignette, photo_grande (vides = photo de l'article), actif. **C'est l'article vendu et stocké.** variante_detail (FK self, null) + quantite_detail : article de gros (carton) qui se **détaille** en `quantite_detail` unités de `variante_detail` (paquets).
- `VarianteValeur` — variante (FK → valeurs), valeur_attribut (FK). unique_together(variante, valeur_attribut).
- `LigneRecette` — variante (FK → lignes_recette), ingredient (FK Variante → utilise_dans_recettes, PROTECT), quantite. **Recette d'un article fabriqué** : ingrédients pour un lot de `Variante.recette_quantite` (déf. 1), plus `Variante.recette_frais` (autres frais par unité). Pas de ligne = pas de recette. À la fabrication (Entrée de stock → Fabrication), chaque ingrédient sort du dépôt (`MouvementStock` `sortie`, reference_type `stock.ConsommationFabrication`, refusé s'il en manque) et le coût de l'article = ingrédients au CUMP / lot + frais. Sans recette : coût saisi à la main.

### stock  (tout est par Variante + Depot)
- `Depot` — boutique (FK), nom, adresse.
- `Stock` — variante (FK), depot (FK), quantite. unique_together(variante, depot).
- `MouvementStock` — variante (FK), depot (FK), type {entree|sortie|ajustement}, quantite, motif, reference_type, reference_id (UUID), utilisateur (FK).
- `TransfertStock` — variante (FK), depot_source (FK → transferts_sortants), depot_destination (FK → transferts_entrants), quantite, utilisateur (FK).
- `PerteStock` — variante (FK, PROTECT), depot (FK → pertes, PROTECT), quantite, motif {perime|abime|vol|don|consommation|autre}, detail (obligatoire si « autre »), valeur (figée au CUMP), utilisateur (FK), annulee, date_annulation. **Sortie sans vente** : crée un `MouvementStock` `sortie` (reference_type `stock.PerteStock`). À distinguer d'un ajustement (correction d'erreur).
- `Detaillage` — depot (FK, PROTECT), type {detailler|regrouper}, variante_source / variante_cible (FK, PROTECT), quantite_source, quantite_cible, cout_unitaire_cible, utilisateur (FK), annulee, date_annulation. **Carton → paquets (ou l'inverse)** — à l'écran « Déballer / Remballer » (carte Stock « Déballage / Remballage ») : une sortie + une entrée (reference_type `stock.Detaillage`), le coût suit (CUMP), aucune écriture comptable ; annulable tant que le résultat est en stock. En caisse, un vendeur peut détailler quand le détail est en rupture.
- `OperationDestockage` — boutique (FK), nom, date_fin (null), utilisateur (FK). **Groupe nommé** de déstockages lancés ensemble (ex. « Liquidation fin d'année ») : création tout-ou-rien, arrêt en un clic, bilan commun.
- `Destockage` — variante (FK → destockages, PROTECT), prix_normal (figé au démarrage), prix_destockage, date_fin (null), statut {en_cours|termine}, motif_fin {date|epuise|manuel}, date_arret, utilisateur (FK), operation (FK OperationDestockage, null). **Prix réduit appliqué automatiquement en caisse** ; s'arrête à date_fin, quand le stock (tous dépôts) tombe à 0, ou à la main. Vente à perte permise.
- `ReleveDormants` — boutique (FK), date, jours_seuil (déf. 60), nombre_articles, valeur_immobilisee. **Photo quotidienne de l'argent qui dort**, prise par les clients à l'ouverture (ajout seul, pas d'unicité par date : plusieurs appareils → l'affichage garde le plus récent).
- `Inventaire` — boutique (FK), depot (FK), statut {en_cours|valide}, utilisateur (FK).
- `LigneInventaire` — inventaire (FK → lignes), variante (FK), qte_theorique, qte_physique, ecart.

### ventes  (une vente sort du stock d'un dépôt)
- `Vente` — boutique (FK), **depot (FK, PROTECT)**, client (FK clients.Client, null), utilisateur (FK), numero, total_brut, remise, total_net, statut {payee|credit|annulee}, commande_client (FK CommandeClient → livraisons, null : la vente est la livraison de cette commande), **date_vente** (moment réel), saisie_differee. **Rapports, journal de caisse et comptabilité lisent `date_vente`**, pas `date_creation` (heure de saisie, et sur le serveur heure de réception par la synchro). Vente faite pendant une coupure, saisie après coup : droit `saisir_vente_differee` (le Patron l'a toujours), 7 jours au plus, jamais dans le futur, numéro du jour de saisie ; espèces dans la caisse du jour réel sauf si elle a été clôturée depuis. Inventaire et contrôle d'abonnement gardent l'heure de saisie.
- `CommandeClient` — boutique (FK), client (FK clients.Client, PROTECT), depot (FK, PROTECT), utilisateur (FK), numero (CMC-…), statut {en_attente|prete|partielle|livree|annulee}, date_livraison_prevue (null), note, total, avance, date_annulation. **Commande enregistrée avant livraison** (carte « Commandes clients » de la page Clients) : le stock ne bouge qu'à la livraison, qui est une `Vente` au prix figé de la commande (livraison partielle possible). D'ici là, le restant à livrer est **réservé** dans le dépôt (affiché dans Stock, la caisse avertit sans bloquer). L'avance va dans le porte-monnaie du client (`MouvementCompteClient` dépôt) et paie la livraison ; `avance` n'en garde que le total. Annuler une vente de livraison remet ses quantités à livrer. Alertes `commande_proche` (aujourd'hui/demain) et `commande_retard`.
- `LigneCommandeClient` — commande (FK → lignes), variante (FK, PROTECT), quantite, quantite_livree, prix_unitaire (figé à la commande), sous_total.
- `LigneVente` — vente (FK → lignes), variante (FK catalogue.Variante, PROTECT), quantite, prix_unitaire, remise, sous_total, prix_normal (null), destockage (FK stock.Destockage, null) — ces deux derniers seulement si vendue en déstockage (bilan : marge, manque à gagner).
- `Paiement` — vente (FK → paiements), mode {especes|mobile_money|carte|credit}, montant.

### achats  (une réception entre en stock d'un dépôt)
- `CommandeAchat` — boutique (FK), fournisseur (FK fournisseurs.Fournisseur, PROTECT), utilisateur (FK), numero, statut {brouillon|commandee|recue|annulee}, total.
- `LigneAchat` — commande (FK → lignes), variante (FK, PROTECT), quantite, prix_achat, sous_total.
- `Reception` — commande (FK → receptions), depot (FK stock.Depot, PROTECT), utilisateur (FK), valeur_recue, montant_paye, mode_paiement {especes|mobile_money|banque} (+ operateur_paiement), annulee, date_annulation. Payé en espèces → sortie de caisse catégorie `paiement_fournisseur` (pas une dépense), rendue à l'annulation ; la comptabilité crédite 571/55x/521 pour la part payée et 401 pour le reste. Réception partielle possible (LigneAchat.quantite_recue) ; annulable si la marchandise est encore en stock (contre-écriture).
- `RetourFournisseur` — commande (FK → retours), reception (FK → retours), depot (FK, PROTECT), motif, montant, avoir, utilisateur (FK). Réduit la dette de la réception ; l'excédent est un avoir à récupérer. Écriture 401/601.
- `LigneRetourFournisseur` — retour (FK → lignes), variante (FK, PROTECT), quantite, prix_achat, sous_total.
- `EvenementCommande` — commande (FK → evenements), type {creee|modifiee|commandee|reception|reception_annulee|retour|paiement|paiement_annule|annulee}, utilisateur (FK), detail, montant (null), reference_id (UUID, null). **Suivi des étapes** d'une commande, ajout seul ; les étapes des commandes antérieures sont reconstituées à l'affichage, jamais écrites.

### clients
- `Client` — boutique (FK), nom, telephone, adresse.
- `Credit` — client (FK → credits), vente (FK ventes.Vente, null), montant, montant_paye, solde, echeance, statut {en_cours|solde}. **Carnet de crédit.**
- `PaiementCredit` — credit (FK → paiements), montant, mode.
- `EcheanceCredit` — credit (FK → echeances), date_echeance, montant. **Échéancier** du crédit client, même principe que `EcheanceDette` (statut calculé ; alertes `credit_proche` J-3 et `credit_retard`).
- `MouvementCompteClient` — client (FK → mouvements_compte), type {depot|utilisation|rendu|annulation}, montant, mode {especes|mobile_money|banque}, operateur, depot (null), vente (null), credit (null), utilisateur, motif. **Porte-monnaie du client** (argent laissé d'avance), ajout seul ; solde = depot + annulation − utilisation − rendu, jamais stocké. Paiement de vente `compte_client` (écriture 419), règlement de crédit par le compte (419/411). Dépôt espèces → entrée de caisse `depot_client` ; Mobile Money → crédité à l'encaisseur. Rendre : rôle `gerer_tresorerie`.

### fournisseurs
- `Fournisseur` — boutique (FK), nom, telephone, adresse, contact.
- `DetteFournisseur` — fournisseur (FK → dettes), commande (FK achats.CommandeAchat, null), reception (FK achats.Reception, null), montant, montant_paye, solde, statut {en_cours|solde}.
- `PaiementDetteFournisseur` — dette (FK → paiements), montant, mode, annulee, date_annulation, annule_par (FK), motif_annulation. Un remboursement annulé reste visible ; son montant revient dans le solde (contre-écriture, retour en caisse si espèces).
- `EcheanceDette` — dette (FK → echeances), date_echeance, montant. **Échéancier** de remboursement : les paiements (libres) couvrent les tranches dans l'ordre des dates ; statut (payée / partielle / à venir / en retard) calculé, jamais stocké. Replanifier = retirer les tranches non couvertes, en ajouter pour le reste dû. Alertes `echeance_proche` (J-3) et `echeance_retard`.
- `MouvementCompteFournisseur` — fournisseur (FK → mouvements_compte), type {avance|avoir|utilisation|remboursement|annulation}, montant, mode, operateur, depot (null), reception (null), retour (null), dette (null), utilisateur, motif. **Avances versées et avoirs de retour** (compte 409), ajout seul ; solde = avance + avoir + annulation − utilisation − remboursement. L'avoir d'un retour y va automatiquement ; une réception (`mode_paiement` `compte_fournisseur`) ou une dette peut être réglée avec.

### configuration
- `Parametre` — boutique (FK), cle, valeur. unique_together(boutique, cle). Réglages dynamiques (devise, TVA, format ticket). **PAS l'interface** (elle reste dans le code React).
- `VersionAppli` — plateforme {windows|android|mac}, numero (« 3.1.0 », comparé chiffre par chiffre), nouveautes, importante, fichier (dans `TELECHARGEMENTS_DIR`) ou nom_fichier_depose (déposé à la main), taille, publiee_par. **Pas de boutique, pas synchronisé.** Publiée par le superuser (site admin → Versions, `api/admin/versions/`) ; `api/versions/derniere/?plateforme=&version=` (public) dit aux applis s'il y a plus récent ; `/telecharger/<plateforme>/` sert le dernier fichier. Les applis **signalent** la nouvelle version au Patron (les autres seulement si le Patron l'active), **jamais de blocage** : il télécharge s'il veut.

### synchronisation
- `JournalSync` — boutique (FK), appareil, table (ex. "ventes.Vente"), enregistrement_id (UUID), action {cree|modifie|supprime}, statut {en_attente|synchronise|conflit}, donnees (JSON).

### administration  (site d'administration client-admin — aucune donnée métier des boutiques)
- `ProfilAdmin` — utilisateur (OneToOne → profil_admin), droits (JSON, clés de `administration/droits.py`), double_verification_exigee, totp_secret, totp_actif, totp_dernier_pas. **Le superuser a tout** (plus gérer les admins, réglages plateforme, journal) ; un admin staff **sans profil** garde tous les droits non réservés (compatibilité). Double vérification par appli d'authentification (TOTP), activée admin par admin par le superuser.
- `JournalAdmin` — admin (FK, null), admin_identifiant, action, boutique (FK, null), boutique_nom, detail, donnees (JSON), origine {espace_admin|bureau}, adresse_ip. Ajout seul.
- API `/api/admin/…` : connexion en 2 étapes (`admin/connexion/` puis `admin/connexion/code/`), jeton marqué `espace_admin`, session bornée à 12 h ; permissions `EstAdmin`, `EstSuperAdmin`, `a_le_droit_admin(cle)`. Les API de l'Espace Admin du bureau (`comptes/views.py`) appliquent les mêmes droits et écrivent au journal (origine `bureau`). L'admin Django est réservé au superuser.
- Client **`client-admin`** (Vite + React, port 5175) : site d'administration séparé, à publier sur un sous-domaine ; son origine doit figurer dans `CORS_ALLOWED_ORIGINS`.
- Fichiers d'API : `views.py` (connexion, profil), `api_boutiques.py` (tableau de bord, boutiques, inscriptions, création), `api_abonnements.py` (paiements, registre, code d'activation, réseau, signalements, comptes), `api_principal.py` (superuser : administrateurs, réglages plateforme, journal ; + changer son mot de passe). Aucune donnée métier des boutiques n'y est lue. `Boutique.actif` n'est appliqué nulle part : ne pas proposer de « désactiver une boutique » sans décider d'abord ce que ça bloque.

### paiements
- `TransactionMobileMoney` — squelette Phase 2 (paiement de vente, adaptateurs simulés).
- `PaiementEnLigne` — boutique, demandeur, formule | option, duree_mois, montant, devise, prestataire, moyen {mobile_money|carte}, numero_payeur (Mobile Money seulement, pré-rempli avec le téléphone du compte, modifiable ; la carte se saisit chez le prestataire), reference (unique), reference_prestataire, statut {en_attente|reussi|echoue}, url_paiement, paiement_abonnement (FK). **Paiement de l'abonnement en ligne** : montant calculé par le serveur (`prix_officiel`), période inscrite au registre (mode `en_ligne`) seulement après vérification auprès du prestataire, une seule fois. Prestataires dans `paiements/prestataires.py` : CinetPay (actif si clés `CINETPAY_APIKEY`/`CINETPAY_SITE_ID` + interrupteur `ReglagesPlateforme.paiement_en_ligne_actif`), simulateur en développement (DEBUG). Payer : Patron ou rôle `gerer_tresorerie`.

## Logique métier attendue (dans les vues/services, pas dans les modèles)

- **Vente validée** → créer un `MouvementStock` de type `sortie` par ligne (variante + depot de la vente) et décrémenter le `Stock` correspondant. Si statut `credit` → créer un `Credit` pour le client.
- **Réception d'achat** → créer un `MouvementStock` de type `entree` (variante + depot de la réception) et incrémenter le `Stock`. Créer/mettre à jour la `DetteFournisseur` si non payé.
- **TransfertStock** → une sortie sur depot_source + une entrée sur depot_destination.
- **Alerte de rupture** quand `Stock.quantite <= Variante.seuil_alerte`.
- `rapports` **ne définit aucun modèle** : il lit les autres apps (CA, bénéfice = prix_vente − prix_achat, top produits, valeur du stock).

## Comptabilité des pertes et du stock (décision)
- Les pertes (`PerteStock`) ne passent **aucune écriture** : le module comptable ne valorise pas encore le stock (achats en 601, pas de 31/6031). Une écriture par perte fausserait les comptes (double comptage à l'inventaire).
- À faire plus tard, après validation d'un comptable SYSCOHADA : une **écriture de variation de stock de fin d'exercice** (6031/31) calculée depuis l'inventaire, qui englobe les pertes.

## Périmètre
- **V1** : les 10 apps ci-dessus.
- **Phase 2** : `paiements` (Wave/Orange Money/MTN), `notifications` (rappels crédit/rupture, ticket WhatsApp).

## Prérequis techniques
- `pip install django Pillow djangorestframework`
- Pillow nécessaire pour les `ImageField` (logo, photos).
- Générer les migrations app par app : `python manage.py makemigrations comptes catalogue stock clients fournisseurs ventes achats configuration synchronisation`.
