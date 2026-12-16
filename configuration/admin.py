from django.contrib import admin

from .models import Parametre, VersionAppli


@admin.register(Parametre)
class ParametreAdmin(admin.ModelAdmin):
    list_display = ("boutique", "cle", "valeur")
    search_fields = ("cle",)
    list_filter = ("boutique",)


@admin.register(VersionAppli)
class VersionAppliAdmin(admin.ModelAdmin):
    list_display = ("plateforme", "numero", "importante", "date_creation", "supprime")
    list_filter = ("plateforme", "importante", "supprime")
