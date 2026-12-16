from django.contrib import admin

from .models import PaiementEnLigne, TransactionMobileMoney


@admin.register(TransactionMobileMoney)
class TransactionMobileMoneyAdmin(admin.ModelAdmin):
    list_display = ("paiement", "fournisseur", "numero_telephone", "statut", "montant", "date_creation")
    list_filter = ("fournisseur", "statut")
    search_fields = ("numero_telephone", "reference_externe")


@admin.register(PaiementEnLigne)
class PaiementEnLigneAdmin(admin.ModelAdmin):
    list_display = ("reference", "boutique", "montant", "devise", "prestataire", "statut", "date_creation")
    list_filter = ("statut", "prestataire", "devise")
    search_fields = ("reference", "reference_prestataire", "boutique__nom")
    readonly_fields = ("donnees_brutes",)
