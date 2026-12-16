#!/usr/bin/env bash
# Récupère la clé de signature Android depuis la copie chiffrée du dépôt
# (nouveau PC, PC formaté…). À lancer dans Git Bash, depuis le dossier du projet :
#     bash securite/recuperer_cle_android.sh
# Demande la phrase de passe choisie au chiffrement, puis recrée
# ~/cles-nafa-boutik/ (nafa-boutik.keystore, cle.properties, LISEZ-MOI.txt).
set -euo pipefail

source_chiffree="$(cd "$(dirname "$0")" && pwd)/cle-android-nafa-boutik.chiffre"
destination="${NAFA_CLE_PARENT:-$HOME}"

if [ -e "$destination/cles-nafa-boutik" ]; then
  echo "Le dossier $destination/cles-nafa-boutik existe déjà : rien n'est écrasé." >&2
  exit 1
fi

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$source_chiffree" | tar -C "$destination" -xf -
echo "Clé récupérée dans $destination/cles-nafa-boutik"
echo "Empreinte attendue (SHA-256) : 7F:68:71:76:66:33:05:AF:2D:D2:C3:7B:3D:0D:E0:AA:C3:87:D0:41:E8:FB:58:A6:38:0B:83:C5:0D:E2:45:AE"
