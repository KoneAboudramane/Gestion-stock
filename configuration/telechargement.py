"""Téléchargement de l'appli Android : adresse fixe /telecharger/android/.

C'est cette adresse (et non le fichier) qui est dans le QR code de
Réglages > Informations boutique : un QR imprimé reste valable quand l'APK
change, et pourra plus tard renvoyer vers le Play Store sans le réimprimer.
Publique (pas de connexion) : la personne qui scanne n'a pas encore l'appli.
"""

from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse, JsonResponse
from django.views.decorators.http import require_GET

from .versions import (
    NOMS_FICHIERS,
    PLATEFORMES,
    TYPES_CONTENU,
    chemin_fichier,
    derniere_version,
    est_plus_recente,
    version_json,
)

PAGE_INDISPONIBLE = """<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nafa Boutik — appli Android</title></head>
<body style="font-family: sans-serif; text-align: center; padding: 3em 1em; color: #1e293b">
<h1 style="font-size: 1.4em">📱 Appli Android bientôt disponible</h1>
<p>Le fichier d'installation n'est pas encore en ligne. Réessayez plus tard
ou demandez au responsable de la boutique.</p>
</body></html>"""


PAGE_SANS_VERSION = """<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nafa Boutik — téléchargement</title></head>
<body style="font-family: sans-serif; text-align: center; padding: 3em 1em; color: #1e293b">
<h1 style="font-size: 1.4em">Téléchargement bientôt disponible</h1>
<p>Aucune version n'est encore en ligne pour cet appareil. Réessayez plus tard
ou demandez au responsable de la boutique.</p>
</body></html>"""


def _servir(chemin, nom, type_contenu):
    reponse = FileResponse(chemin.open("rb"), as_attachment=True, filename=nom, content_type=type_contenu)
    # Toujours la dernière version : pas de copie gardée par le navigateur ou un proxy.
    reponse["Cache-Control"] = "no-store"
    return reponse


@require_GET
def telecharger_plateforme(request, plateforme):
    """/telecharger/<plateforme>/ : fichier de la dernière version publiée (site d'administration → Versions)."""
    if plateforme not in PLATEFORMES:
        raise Http404
    version = derniere_version(plateforme)
    chemin = chemin_fichier(version)
    if chemin is not None:
        base, extension = NOMS_FICHIERS[plateforme].rsplit(".", 1)
        nom = f"{base}-{version.numero}.{extension}"  # ex. nafa-boutik-windows-3.1.0.exe
        return _servir(chemin, nom, TYPES_CONTENU[plateforme])
    if plateforme == "android":
        return telecharger_android(request)
    return HttpResponse(PAGE_SANS_VERSION, status=404)


@require_GET
def derniere_version_vue(request):
    """
    Publique (l'appli peut demander avant la connexion) : dernière version de
    chaque plateforme, ou d'une seule avec ?plateforme= ; avec ?version=, dit si
    celle publiée est plus récente que celle installée.
    """
    plateforme = request.GET.get("plateforme", "")
    installee = request.GET.get("version", "")
    if plateforme:
        if plateforme not in PLATEFORMES:
            return JsonResponse({"detail": "Plateforme inconnue."}, status=400)
        version = derniere_version(plateforme)
        donnees = version_json(version, request)
        return JsonResponse({
            "plateforme": plateforme,
            "derniere": donnees,
            "mise_a_jour_disponible": bool(version and installee and est_plus_recente(version.numero, installee)),
        })
    return JsonResponse({p: version_json(derniere_version(p), request) for p in PLATEFORMES})


@require_GET
def telecharger_android(request):
    """Ancienne adresse (QR imprimés) : APK publié par Versions s'il existe, sinon l'APK déposé à la main."""
    chemin = chemin_fichier(derniere_version("android"))
    if chemin is not None:
        return _servir(chemin, NOMS_FICHIERS["android"], TYPES_CONTENU["android"])
    fichier = settings.TELECHARGEMENTS_DIR / settings.APK_ANDROID_NOM
    if not fichier.is_file():
        return HttpResponse(PAGE_INDISPONIBLE, status=404)
    reponse = FileResponse(
        fichier.open("rb"),
        as_attachment=True,
        filename=settings.APK_ANDROID_NOM,
        content_type="application/vnd.android.package-archive",
    )
    # Toujours la dernière version : pas de copie gardée par le navigateur ou un proxy.
    reponse["Cache-Control"] = "no-store"
    return reponse
