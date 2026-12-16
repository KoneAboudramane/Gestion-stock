# Appli Android : signature et numéro de version

## La clé de signature

Les téléphones n'acceptent une mise à jour de Nafa Boutik que si l'APK est signé
avec **la même clé** que l'appli déjà installée. Cette clé est un fichier, gardé
**hors du projet** et **jamais sur GitHub** :

```
C:\Users\<vous>\cles-nafa-boutik\
    nafa-boutik.keystore   ← la clé
    cle.properties         ← son nom interne et ses mots de passe
    LISEZ-MOI.txt
```

Empreinte SHA-256 attendue :
`7F:68:71:76:66:33:05:AF:2D:D2:C3:7B:3D:0D:E0:AA:C3:87:D0:41:E8:FB:58:A6:38:0B:83:C5:0D:E2:45:AE`

(C'est la clé qui a signé les premiers APK diffusés ; elle a été gardée pour que
les téléphones déjà équipés puissent se mettre à jour sans désinstaller.)

**Gardez toujours une copie de ce dossier hors du PC** (clé USB, Google Drive).
Si elle est perdue, aucun téléphone ne pourra plus mettre l'appli à jour
par-dessus : il faudrait la désinstaller, et les données gardées seulement sur
le téléphone seraient perdues.

La construction (`client-web/android/app/build.gradle`) **refuse de fabriquer un
APK sans cette clé**, pour ne jamais diffuser un APK signé avec une autre.

## Construire l'APK sur GitHub (sans la clé sur le PC)

La clé est aussi rangée dans les **secrets** du dépôt GitHub
(Settings → Secrets and variables → Actions) : `NAFA_CLE_KEYSTORE` (la clé en
base64) et `NAFA_CLE_PROPRIETES` (le contenu de `cle.properties`). Chiffrés,
invisibles même sur un dépôt public, utilisables seulement par les workflows.

1. GitHub → onglet **Actions** → **Build appli Android (APK)** → **Run workflow**
   (ou `gh workflow run build-android.yml`).
2. À la fin (quelques minutes), télécharger l'artefact **nafa-boutik-android** :
   il contient `nafa-boutik-<version>.apk`, dont la signature a été vérifiée.
3. Le publier dans le site d'administration → **Versions des applis**.

GitHub ne rend jamais un secret : ce n'est **pas une sauvegarde récupérable**.
Garder aussi la copie sur clé USB / Google Drive.

Remplacer la clé dans les secrets (si elle change un jour) :
`base64 -w0 nafa-boutik.keystore | gh secret set NAFA_CLE_KEYSTORE` puis
`gh secret set NAFA_CLE_PROPRIETES < cle.properties`.

## Copie chiffrée dans le dépôt (sauvegarde récupérable)

`securite/cle-android-nafa-boutik.chiffre` est le dossier `cles-nafa-boutik`
chiffré (AES-256, phrase de passe choisie par le propriétaire, jamais écrite
nulle part). Le dépôt étant public, **la phrase est la seule protection** :
longue, et à ne jamais oublier.

- Fabriquer / refaire la copie : `bash securite/chiffrer_cle_android.sh` (Git Bash).
- Récupérer la clé sur un nouveau PC : `bash securite/recuperer_cle_android.sh`
  → recrée `~/cles-nafa-boutik/`.

## Sur un nouveau PC

1. Installer Node, le JDK 21 et le SDK Android ; cloner le projet depuis GitHub ;
   `npm install` dans `client-web`.
2. Récupérer la clé : `bash securite/recuperer_cle_android.sh` (phrase de passe),
   ou copier le dossier `cles-nafa-boutik` depuis une autre sauvegarde dans
   `C:\Users\<vous>\cles-nafa-boutik\`
   (ou ailleurs, en indiquant le chemin dans la variable d'environnement `NAFA_CLE_DIR`).
3. Construire comme d'habitude (`npm run build`, `npx cap sync android`,
   puis `gradlew assembleDebug` dans `client-web/android`).
4. Contrôle facultatif : `apksigner verify --print-certs app-debug.apk` doit
   afficher l'empreinte ci-dessus.

## Le numéro de version

Un seul endroit à changer : le champ `version` de **`client-web/package.json`**
— et le même dans `client-electron/package.json` (la construction Android
s'arrête si les deux diffèrent).

Android en tire tout seul `versionName` et `versionCode` :
3.1.0 → 30100, 3.1.1 → 30101, 3.2.0 → 30200 (toujours croissant, sinon le
téléphone refuse la mise à jour). Les chiffres après le premier point vont de
0 à 99.

Puis publier le fichier dans le site d'administration → **Versions des applis**,
avec le même numéro.
