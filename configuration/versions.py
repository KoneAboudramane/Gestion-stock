"""
Versions des applis installables : dernière version par plateforme et
comparaison des numéros. Voir configuration.models.VersionAppli.
"""

import re
from pathlib import Path

from django.conf import settings

from .models import VersionAppli

PLATEFORMES = [c for c, _ in VersionAppli.Plateforme.choices]

# Nom proposé au téléchargement, par plateforme.
NOMS_FICHIERS = {
    "windows": "nafa-boutik-windows.exe",
    "android": "nafa-boutik.apk",
    "mac": "nafa-boutik-mac.dmg",
}
TYPES_CONTENU = {
    "windows": "application/vnd.microsoft.portable-executable",
    "android": "application/vnd.android.package-archive",
    "mac": "application/x-apple-diskimage",
}


def cle_version(numero):
    """« 3.10.2 » → (3, 10, 2) ; tout ce qui n'est pas un nombre est ignoré (« v3.1-beta » → (3, 1))."""
    return tuple(int(n) for n in re.findall(r"\d+", numero or ""))


def est_plus_recente(numero, que):
    return cle_version(numero) > cle_version(que)


def numero_valide(numero):
    return bool(re.fullmatch(r"\d+(\.\d+){0,3}", (numero or "").strip()))


def derniere_version(plateforme):
    """La version au numéro le plus élevé (pas la plus récemment saisie) ; None s'il n'y en a pas."""
    versions = list(VersionAppli.objects.filter(plateforme=plateforme, supprime=False))
    return max(versions, key=lambda v: cle_version(v.numero), default=None)


def chemin_fichier(version):
    """Fichier d'installation de cette version sur le disque, ou None s'il manque."""
    if version is None:
        return None
    if version.fichier:
        chemin = Path(version.fichier.path)
    elif version.nom_fichier_depose:
        chemin = Path(settings.TELECHARGEMENTS_DIR) / Path(version.nom_fichier_depose).name
    else:
        return None
    return chemin if chemin.is_file() else None


def version_json(version, request=None):
    if version is None:
        return None
    lien = f"/telecharger/{version.plateforme}/"
    return {
        "plateforme": version.plateforme,
        "plateforme_libelle": version.get_plateforme_display(),
        "numero": version.numero,
        "nouveautes": version.nouveautes,
        "importante": version.importante,
        "date": version.date_creation,
        "taille": version.taille,
        "fichier_present": chemin_fichier(version) is not None,
        "url_telechargement": request.build_absolute_uri(lien) if request is not None else lien,
    }
