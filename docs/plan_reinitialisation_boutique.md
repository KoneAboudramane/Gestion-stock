# Réinitialisation de la boutique — plan (validé le 2026-12-14)

Besoin : le frère (utilisateur réel) veut repartir avec une boutique « comme neuve ».

## Décisions validées
- **Deux niveaux**, au choix du Patron :
  1. **Effacer l'activité** : ventes, commandes, achats/réceptions/retours, mouvements et stocks, pertes,
     déballages, déstockages, inventaires, crédits/dettes/échéanciers, porte-monnaie clients/fournisseurs,
     caisse/dépenses/transferts/clôtures, notifications/messages, écritures comptables.
     Gardés : articles, catégories, unités, clients, fournisseurs, dépôts, employés, rôles, réglages.
  2. **Tout effacer** : niveau 1 + articles, catégories, unités, attributs, recettes, clients, fournisseurs,
     réglages, employés, rôles créés en plus, dépôts sauf un.
     Gardés : infos et logo de la boutique, abonnement et options (et le réglage `code_activation`),
     le ou les comptes Patron, les 3 rôles de base, **le dépôt le plus ancien**.
- **Version A** (choix de l'utilisateur, car certaines boutiques n'ont que des données locales) :
  réinitialisation possible **hors ligne** ; le serveur est réinitialisé automatiquement à la prochaine connexion.
- Lancée **uniquement depuis le poste principal** (ou un appareil seul), jamais depuis une caisse en réseau.
- Confirmation : **mot de passe du Patron** (réservé au Patron).
- Sauvegarde complète automatique **avant** d'effacer (poste qui réinitialise ET appareils qui suivent).
- Autres appareils : effacement **automatique** + message d'information, puis rechargement complet.
- Risque accepté et affiché : ventes faites sur un autre appareil entre la réinitialisation et sa synchro = effacées
  (récupérables dans la sauvegarde automatique de cet appareil).

## Mécanisme : numéro de génération
- `Boutique.generation_donnees` (0 au départ) + `date_reinitialisation` ; protégés du push générique.
- Le poste qui réinitialise : sauvegarde → efface en local → génération + 1 → note une « réinitialisation à
  transmettre » (génération, niveau, date).
- Synchro : le client envoie sa génération à chaque push/pull. Le poste qui a une réinitialisation à transmettre
  l'envoie d'abord (`POST sync/reinitialiser/`) : le serveur efface, passe à la nouvelle génération, puis le poste
  pousse ce qu'il a fait depuis et recharge tout.
- Génération différente de celle du serveur (ou absente alors que le serveur est > 0) → **409
  `boutique_reinitialisee`** : l'appareil sauvegarde, s'efface et recharge tout depuis le serveur.
- Réseau local : même règle entre poste principal et caisses (le principal fait autorité).

## Lots
1. **Serveur** : champs + migration, service d'effacement (2 niveaux), endpoint, contrôle de génération sur
   push/pull, tests.
2. **Bureau** (client-electron) : effacement local, génération, transmission, suivi en cas de 409.
3. **Web / mobile** (client-web, IndexedDB) : idem.
4. **Réseau local** + écran Réglages (Patron, niveau, mot de passe, avertissements).

## Avancement
- **Lot 1 (serveur) fait le 2026-12-14** : `synchronisation/reinitialisation.py`, `sync/reinitialiser/`, 409 sur
  push/pull, migration `comptes/0020_generation_donnees`, tests `synchronisation/tests_reinitialisation.py`.
- **Lot 2 (bureau) fait le 2026-12-14** : `electron/services/reinitialisation.ts` (table locale
  `reinitialisation_boutique`, copie `.avant-reinitialisation-<date>` + sauvegarde chiffrée si paramétrée),
  `sync.ts::synchroniser` (transmet, envoie la génération, suit un 409), IPC `reinitialisation:*`,
  rechargement de l'appli après « suivie » (`CLE_REINITIALISATION_SUIVIE`, message à afficher au lot 4).
  « Tout effacer » ne recrée pas les unités par défaut (bouton « Ajouter les unités courantes » existant).
- **Lot 3 (web / mobile) fait le 2026-12-14** : `client-web/src/services/reinitialisation.ts` (magasin IndexedDB
  `reinitialisation_boutique`, base v17), `sync/index.ts` (même logique que le bureau), `api.reinitialisation`,
  rechargement après « suivie ». Copie avant effacement : sauvegarde paramétrée (téléphone), sinon dans un
  navigateur un `.gsbak` chiffré avec le mot de passe du Patron est téléchargé ; un appareil qui **suit** sans
  sauvegarde paramétrée n'a pas de copie. Pas de suite de tests dans client-web : vérifié par un essai
  fake-indexeddb hors projet (3 cas).
- **Lot 4 (réseau local + écran) fait le 2026-12-14** : le poste principal (bureau `reseauPrincipal.ts`, web
  `services/reseauPrincipal.ts`) refuse en 409 une caisse d'une autre génération ; la caisse suit (efface, recharge
  depuis le principal, l'écran se recharge). Écran : carte « ♻️ Réinitialiser la boutique » dans Réglages (Patron
  seulement, refusée sur une caisse), choix du niveau avec listes effacé/gardé, avertissements, case « J'ai compris »,
  mot de passe ; `BandeauReinitialisation` (message après rechargement + rappel tant que pas envoyé au serveur).
  Composant commun `components/Reinitialisation.tsx` (bureau + web). **Reste : vérification à l'écran, puis test réel
  sur 2 appareils.**
