"""
App configuration : réglages dynamiques par boutique (devise, TVA, format ticket...).
Stocke des paramètres, PAS l'interface (celle-ci reste dans le code React).
"""
from django.db import models

from core.models import ModeleBase


class Parametre(ModeleBase):
    boutique = models.ForeignKey(
        "comptes.Boutique", on_delete=models.CASCADE, related_name="parametres"
    )
    cle = models.CharField(max_length=100)
    valeur = models.TextField(blank=True)

    class Meta:
        unique_together = ("boutique", "cle")

    def __str__(self):
        return f"{self.cle} = {self.valeur}"


def stockage_telechargements():
    """Fichiers d'installation : dans TELECHARGEMENTS_DIR (hors MEDIA, servis par /telecharger/<plateforme>/)."""
    from django.conf import settings
    from django.core.files.storage import FileSystemStorage

    return FileSystemStorage(location=settings.TELECHARGEMENTS_DIR)


class VersionAppli(ModeleBase):
    """
    Version publiée d'une appli installable (bureau Windows/Mac, Android), par
    l'administrateur de la plateforme (site d'administration → Versions).
    Pas de boutique : c'est la même pour tous. Les applis comparent leur numéro
    au dernier publié et le signalent ; rien n'est jamais bloqué, le patron
    télécharge s'il veut (décision du 2026-12-16).
    """

    class Plateforme(models.TextChoices):
        WINDOWS = "windows", "Windows (PC)"
        ANDROID = "android", "Android (téléphone)"
        MAC = "mac", "Mac"

    plateforme = models.CharField(max_length=20, choices=Plateforme.choices)
    # « 3.1.0 » : comparé chiffre par chiffre (configuration/versions.py).
    numero = models.CharField(max_length=20)
    nouveautes = models.TextField(blank=True)
    # Mise à jour importante : signalée plus fort, jamais bloquante.
    importante = models.BooleanField(default=False)
    fichier = models.FileField(upload_to="versions/", storage=stockage_telechargements, blank=True)
    # Fichier déposé à la main sur le serveur (dans TELECHARGEMENTS_DIR), si l'envoi par le site est trop lourd.
    nom_fichier_depose = models.CharField(max_length=200, blank=True)
    taille = models.PositiveBigIntegerField(default=0)
    publiee_par = models.ForeignKey(
        "comptes.Utilisateur", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        ordering = ["-date_creation"]

    def __str__(self):
        return f"{self.get_plateforme_display()} {self.numero}"
