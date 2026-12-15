from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import EstMembreBoutique, SynchroAutorisee

from .reinitialisation import NIVEAUX, ReinitialisationRefusee, reinitialiser_boutique
from .serializers import EntreeChangementSerializer
from .services import traiter_pull, traiter_push


def _generation_recue(valeur):
    """Génération envoyée par l'appareil ; absente (anciennes versions) = 0."""
    try:
        return int(valeur or 0)
    except (TypeError, ValueError):
        return -1


def _boutique_a_jour(request):
    """La boutique avec sa génération relue en base (une réinitialisation a pu arriver entre-temps)."""
    boutique = request.user.boutique
    boutique.refresh_from_db(fields=["generation_donnees", "date_reinitialisation"])
    return boutique


def _refus_generation(boutique):
    return Response(
        {
            "code": "boutique_reinitialisee",
            "generation": boutique.generation_donnees,
            "date_reinitialisation": boutique.date_reinitialisation,
            "detail": "La boutique a été réinitialisée par le Patron : cet appareil doit s'effacer et tout recharger.",
        },
        status=status.HTTP_409_CONFLICT,
    )


class PushView(APIView):
    permission_classes = [EstMembreBoutique, SynchroAutorisee]

    def post(self, request):
        boutique = _boutique_a_jour(request)
        if _generation_recue(request.data.get("generation")) != boutique.generation_donnees:
            return _refus_generation(boutique)
        appareil = request.data.get("appareil", "")
        changements = []
        for item in request.data.get("changements", []):
            serializer = EntreeChangementSerializer(data=item)
            serializer.is_valid(raise_exception=True)
            changements.append(serializer.validated_data)

        resultats = traiter_push(boutique, appareil, changements)
        return Response({"resultats": resultats})


class PullView(APIView):
    permission_classes = [EstMembreBoutique, SynchroAutorisee]

    def get(self, request):
        boutique = _boutique_a_jour(request)
        if _generation_recue(request.query_params.get("generation")) != boutique.generation_donnees:
            return _refus_generation(boutique)
        depuis_brut = request.query_params.get("depuis")
        depuis = parse_datetime(depuis_brut) if depuis_brut else None
        if depuis and timezone.is_naive(depuis):
            depuis = timezone.make_aware(depuis)

        resultat = traiter_pull(boutique, depuis)
        resultat["generation"] = boutique.generation_donnees
        return Response(resultat)


class ReinitialiserView(APIView):
    """
    Transmet au serveur une réinitialisation faite sur le poste du Patron
    (docs/plan_reinitialisation_boutique.md). Le mot de passe a été vérifié sur
    le poste, peut-être hors ligne : ici, le compte Patron connecté suffit.
    """

    permission_classes = [EstMembreBoutique, SynchroAutorisee]

    def post(self, request):
        utilisateur = request.user
        if not (utilisateur.role_id and utilisateur.role.nom == "Patron"):
            return Response(
                {"detail": "Seul le Patron peut réinitialiser la boutique."}, status=status.HTTP_403_FORBIDDEN
            )
        niveau = request.data.get("niveau")
        generation = _generation_recue(request.data.get("generation"))
        if niveau not in NIVEAUX or generation < 1:
            return Response({"detail": "Demande de réinitialisation invalide."}, status=status.HTTP_400_BAD_REQUEST)
        date = parse_datetime(str(request.data.get("date") or "")) or None
        if date is not None and timezone.is_naive(date):
            date = timezone.make_aware(date)
        if date is not None and date > timezone.now():
            date = timezone.now()
        appareil = str(request.data.get("appareil") or "")[:100]

        boutique = utilisateur.boutique
        try:
            deja_faite, compteurs = reinitialiser_boutique(
                boutique, niveau, generation, appareil=appareil, date=date,
                depot_conserve_id=request.data.get("depot_conserve") or None,
            )
        except ReinitialisationRefusee:
            boutique.refresh_from_db()
            return _refus_generation(boutique)

        if not deja_faite:
            from administration.services import journaliser

            libelle = "Tout effacer" if niveau == "tout" else "Effacer l'activité"
            journaliser(
                request, utilisateur, "reinitialisation_boutique", boutique=boutique,
                detail=f"Réinitialisation par le Patron ({libelle}), génération {generation}.",
                donnees={"niveau": niveau, "generation": generation, "supprimes": compteurs},
                origine="bureau",
            )
        return Response({"generation": generation, "deja_faite": deja_faite})
