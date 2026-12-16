from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("transactions-mobile-money", views.TransactionMobileMoneyViewSet, basename="transactionmobilemoney")

urlpatterns = [
    path("", include(router.urls)),
    # Paiement en ligne de l'abonnement.
    path("paiements/abonnement/", views.PaiementAbonnementEnLigneView.as_view(), name="paiement-abonnement"),
    path("paiements/abonnement/<str:reference>/", views.StatutPaiementEnLigneView.as_view(), name="paiement-abonnement-statut"),
    path("paiements/notification/<str:prestataire>/", views.NotificationPaiementView.as_view(), name="paiement-notification"),
    path("paiements/retour/", views.retour_paiement, name="paiement-retour"),
    path("paiements/simulateur/<str:reference>/", views.simulateur_paiement, name="paiement-simulateur"),
]
