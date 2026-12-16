"""
App paiements (Phase 2) : intégration mobile money (Wave, Orange Money, MTN).
Une TransactionMobileMoney trace la tentative de paiement d'un ventes.Paiement
existant (mode="mobile_money") auprès d'un prestataire. Squelette avec
adaptateurs simulés (adaptateurs.py) en attendant les clés d'API réelles.
"""
from django.db import models

from core.models import ModeleBase


class TransactionMobileMoney(ModeleBase):
    class Fournisseur(models.TextChoices):
        WAVE = "wave", "Wave"
        ORANGE_MONEY = "orange_money", "Orange Money"
        MTN = "mtn", "MTN Mobile Money"

    class Statut(models.TextChoices):
        EN_ATTENTE = "en_attente", "En attente"
        REUSSIE = "reussie", "Réussie"
        ECHOUEE = "echouee", "Échouée"

    paiement = models.ForeignKey(
        "ventes.Paiement", on_delete=models.CASCADE, related_name="transactions_mobile_money"
    )
    fournisseur = models.CharField(max_length=20, choices=Fournisseur.choices)
    numero_telephone = models.CharField(max_length=30)
    reference_externe = models.CharField(max_length=100, blank=True)
    statut = models.CharField(max_length=15, choices=Statut.choices, default=Statut.EN_ATTENTE)
    montant = models.DecimalField(max_digits=12, decimal_places=2)
    donnees_brutes = models.JSONField(default=dict, blank=True)

    def __str__(self):
        return f"{self.get_fournisseur_display()} : {self.montant} ({self.statut})"


class PaiementEnLigne(ModeleBase):
    """
    Paiement de l'abonnement (formule ou option) par un prestataire en ligne
    (paiements/prestataires.py : CinetPay, ou le simulateur en développement).
    Le montant est fixé par le serveur depuis la grille de la devise de la
    boutique ; la période n'est inscrite au registre (comptes.PaiementAbonnement)
    qu'une fois le paiement confirmé auprès du prestataire, une seule fois.
    """

    class Statut(models.TextChoices):
        EN_ATTENTE = "en_attente", "En attente"
        REUSSI = "reussi", "Réussi"
        ECHOUE = "echoue", "Échoué"

    boutique = models.ForeignKey("comptes.Boutique", on_delete=models.CASCADE, related_name="paiements_en_ligne")
    demandeur = models.ForeignKey(
        "comptes.Utilisateur", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    formule = models.CharField(max_length=20, blank=True)
    option = models.CharField(max_length=20, blank=True)
    duree_mois = models.PositiveSmallIntegerField()
    montant = models.DecimalField(max_digits=12, decimal_places=2)
    devise = models.CharField(max_length=3)
    prestataire = models.CharField(max_length=20)
    # Moyen choisi dans l'appli (la carte elle-même se saisit chez le prestataire, jamais chez nous).
    moyen = models.CharField(max_length=20, blank=True)
    # Numéro Mobile Money qui paie (pré-rempli avec le téléphone du patron, modifiable).
    numero_payeur = models.CharField(max_length=30, blank=True)
    # Notre identifiant de transaction, transmis au prestataire (unique).
    reference = models.CharField(max_length=40, unique=True)
    reference_prestataire = models.CharField(max_length=100, blank=True)
    statut = models.CharField(max_length=15, choices=Statut.choices, default=Statut.EN_ATTENTE)
    url_paiement = models.TextField(blank=True)
    message = models.CharField(max_length=255, blank=True)
    donnees_brutes = models.JSONField(default=dict, blank=True)
    date_confirmation = models.DateTimeField(null=True, blank=True)
    paiement_abonnement = models.ForeignKey(
        "comptes.PaiementAbonnement", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        ordering = ["-date_creation"]

    def __str__(self):
        return f"{self.reference} — {self.montant} {self.devise} ({self.get_statut_display()})"
