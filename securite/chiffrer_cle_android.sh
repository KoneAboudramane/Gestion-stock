#!/usr/bin/env bash
# Fabrique la copie CHIFFRÉE de la clé de signature Android, à ranger sur GitHub.
# À lancer dans Git Bash, depuis le dossier du projet :
#     bash securite/chiffrer_cle_android.sh
# Le mot de passe est demandé ici (rien ne s'affiche quand on tape) : choisissez une
# longue phrase (au moins 16 caractères) et NE L'OUBLIEZ JAMAIS — sans elle, cette
# copie est inutilisable. Le dépôt étant public, la phrase est la seule protection.
set -euo pipefail

dossier_cle="${NAFA_CLE_DIR:-$HOME/cles-nafa-boutik}"
sortie="$(cd "$(dirname "$0")" && pwd)/cle-android-nafa-boutik.chiffre"

if [ ! -f "$dossier_cle/nafa-boutik.keystore" ] || [ ! -f "$dossier_cle/cle.properties" ]; then
  echo "Clé introuvable dans $dossier_cle" >&2
  exit 1
fi

echo "=================================================================="
echo " COPIE CHIFFRÉE DE LA CLÉ ANDROID NAFA BOUTIK"
echo "=================================================================="
echo
echo " Choisissez une NOUVELLE phrase de passe : longue (16 caractères ou"
echo " plus), sans votre nom ni votre date. Notez-la dans un carnet."
echo " Quand vous tapez, RIEN NE S'AFFICHE : c'est normal."
echo
echo " ÉTAPE 1/3 : tapez votre phrase, puis Entrée."
echo " ÉTAPE 2/3 : (Verifying) retapez la même phrase, puis Entrée."
echo
tar -C "$(dirname "$dossier_cle")" -cf - "$(basename "$dossier_cle")" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -out "$sortie"

echo
echo "Copie chiffrée créée : $sortie"
echo " ÉTAPE 3/3 : contrôle. Retapez une dernière fois la même phrase, puis Entrée."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$sortie" | tar -tf - >/dev/null
echo "OK : la copie se déchiffre correctement. Elle peut être commitée et poussée."
