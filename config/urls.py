from django.contrib import admin
from django.urls import include, path

from configuration.telechargement import derniere_version_vue, telecharger_android, telecharger_plateforme

urlpatterns = [
    path("admin/", admin.site.urls),
    path("telecharger/android/", telecharger_android, name="telecharger-android"),
    path("telecharger/<str:plateforme>/", telecharger_plateforme, name="telecharger-plateforme"),
    # Publique : les applis comparent leur numéro de version au dernier publié.
    path("api/versions/derniere/", derniere_version_vue, name="versions-derniere"),
    path("api/", include("comptes.urls")),
    path("api/", include("catalogue.urls")),
    path("api/", include("stock.urls")),
    path("api/", include("ventes.urls")),
    path("api/", include("fournisseurs.urls")),
    path("api/", include("achats.urls")),
    path("api/", include("clients.urls")),
    path("api/", include("tresorerie.urls")),
    path("api/", include("rapports.urls")),
    path("api/", include("synchronisation.urls")),
    path("api/", include("configuration.urls")),
    path("api/", include("paiements.urls")),
    path("api/", include("notifications.urls")),
    path("api/", include("comptabilite.urls")),
    path("api/", include("administration.urls")),
]
