from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from core.permissions import EstMembreBoutique, FiltreBoutiqueMixin, a_la_permission

from .models import TransactionMobileMoney
from .serializers import InitierTransactionSerializer, TransactionMobileMoneySerializer
from .services import initier_paiement_mobile_money

PeutVendre = a_la_permission("vendre")


class TransactionMobileMoneyViewSet(
    FiltreBoutiqueMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet
):
    """Pas de create() standard : une transaction naît de l'action "initier"."""

    serializer_class = TransactionMobileMoneySerializer
    queryset = TransactionMobileMoney.objects.all()
    chemin_boutique = "paiement__vente__boutique"
    permission_classes = [EstMembreBoutique, PeutVendre]

    @action(detail=False, methods=["post"])
    def initier(self, request):
        entree = InitierTransactionSerializer(data=request.data, context={"request": request})
        entree.is_valid(raise_exception=True)
        transaction_creee = initier_paiement_mobile_money(**entree.validated_data)
        return Response(
            TransactionMobileMoneySerializer(transaction_creee).data,
            status=status.HTTP_201_CREATED,
        )


# --- Paiement en ligne de l'abonnement ----------------------------------------------

from django.conf import settings
from django.core.exceptions import ValidationError
from django.http import Http404, HttpResponse, HttpResponseRedirect
from django.utils.html import escape
from django.views.decorators.csrf import csrf_exempt
from rest_framework import permissions, serializers
from rest_framework.views import APIView

from .models import PaiementEnLigne
from .prestataires import ErreurPrestataire
from .services import confirmer_paiement_en_ligne, creer_paiement_en_ligne, paiement_en_ligne_disponible


class PeutPayerAbonnement(permissions.BasePermission):
    """Le Patron (réglages) ou un rôle qui gère la trésorerie (décision du 2026-12-15)."""

    message = "Votre rôle ne permet pas de payer l'abonnement."

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated and user.role_id):
            return False
        droits = user.role.permissions or {}
        return bool(droits.get("gerer_utilisateurs_reglages") or droits.get("gerer_tresorerie"))


def _url_base(request):
    return settings.URL_PUBLIQUE or request.build_absolute_uri("/").rstrip("/")


def _paiement_json(p):
    return {
        "reference": p.reference,
        "statut": p.statut,
        "statut_libelle": p.get_statut_display(),
        "formule": p.formule,
        "option": p.option,
        "duree_mois": p.duree_mois,
        "montant": p.montant,
        "devise": p.devise,
        "moyen": p.moyen,
        "numero_payeur": p.numero_payeur,
        "url_paiement": p.url_paiement,
        "message": p.message,
        "date": p.date_creation,
        "date_confirmation": p.date_confirmation,
    }


class NouveauPaiementSerializer(serializers.Serializer):
    formule = serializers.ChoiceField(choices=["essentiel", "pro"], required=False, allow_blank=True, default="")
    option = serializers.ChoiceField(choices=["en_ligne", "reseau", "mobile"], required=False, allow_blank=True, default="")
    duree_mois = serializers.ChoiceField(choices=[1, 3, 6, 12])
    moyen = serializers.ChoiceField(choices=["mobile_money", "carte"], default="mobile_money")
    numero = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")

    def validate(self, d):
        if not d["formule"] and not d["option"]:
            raise serializers.ValidationError("Choisissez une formule ou une option.")
        if d["moyen"] == "mobile_money":
            chiffres = "".join(c for c in d["numero"] if c.isdigit())
            if not 8 <= len(chiffres) <= 15:
                raise serializers.ValidationError(
                    {"numero": "Indiquez le numéro Mobile Money qui va payer (8 chiffres au moins)."}
                )
            d["numero"] = ("+" if d["numero"].strip().startswith("+") else "") + chiffres
        else:
            d["numero"] = ""  # la carte se saisit sur la page du prestataire, jamais chez nous
        return d


class PaiementAbonnementEnLigneView(APIView):
    """GET : le bouton est-il disponible (+ derniers paiements) ; POST : ouvrir un paiement."""

    permission_classes = [EstMembreBoutique, PeutPayerAbonnement]

    def get(self, request):
        from comptes.services import etat_options, grille_tarifs, grille_tarifs_options

        boutique = request.user.boutique
        return Response({
            **paiement_en_ligne_disponible(boutique),
            # Tarifs ici aussi : un gérant (trésorerie) n'a pas accès au détail de l'abonnement.
            "formule": boutique.formule,
            # Pré-remplit « Numéro Mobile Money » dans l'appli (toujours modifiable).
            "telephone_payeur": request.user.telephone or "",
            "tarifs": grille_tarifs(boutique.devise_abonnement),
            "tarifs_options": grille_tarifs_options(boutique.devise_abonnement),
            "options": etat_options(boutique),
            "paiements": [_paiement_json(p) for p in boutique.paiements_en_ligne.filter(supprime=False)[:10]],
        })

    def post(self, request):
        entree = NouveauPaiementSerializer(data=request.data)
        entree.is_valid(raise_exception=True)
        try:
            paiement = creer_paiement_en_ligne(
                request.user.boutique, request.user, url_base=_url_base(request), **entree.validated_data
            )
        except ValidationError as erreur:
            return Response({"detail": erreur.messages[0]}, status=status.HTTP_400_BAD_REQUEST)
        except ErreurPrestataire as erreur:
            return Response({"detail": str(erreur)}, status=status.HTTP_502_BAD_GATEWAY)
        return Response(_paiement_json(paiement), status=status.HTTP_201_CREATED)


class StatutPaiementEnLigneView(APIView):
    """L'appli suit son paiement : chaque lecture redemande l'état au prestataire tant qu'il est en attente."""

    permission_classes = [EstMembreBoutique, PeutPayerAbonnement]

    def get(self, request, reference):
        paiement = request.user.boutique.paiements_en_ligne.filter(reference=reference).first()
        if paiement is None:
            return Response({"detail": "Paiement introuvable."}, status=status.HTTP_404_NOT_FOUND)
        try:
            paiement = confirmer_paiement_en_ligne(reference)
        except ErreurPrestataire:
            pass  # le prestataire ne répond pas : l'état reste « en attente », l'appli redemandera.
        return Response(_paiement_json(paiement))


class NotificationPaiementView(APIView):
    """
    Appelée par le prestataire quand un paiement change d'état. Son contenu
    n'est pas cru : il sert seulement à savoir QUEL paiement revérifier.
    """

    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def post(self, request, prestataire):
        reference = str(request.data.get("cpm_trans_id") or request.data.get("transaction_id") or "")
        if reference:
            try:
                confirmer_paiement_en_ligne(reference)
            except ErreurPrestataire:
                return Response({"detail": "verification impossible"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"detail": "ok"})

    def get(self, request, prestataire):
        # Certains prestataires testent l'adresse par un GET : répondre simplement.
        return Response({"detail": "ok"})


def _page(titre, texte, boutons=""):
    return HttpResponse(
        f"""<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>{escape(titre)} — Nafa Boutik</title>
<style>body{{font-family:system-ui,sans-serif;background:#f1f5f9;margin:0;display:grid;place-items:center;min-height:100vh}}
main{{background:#fff;border-radius:16px;padding:2rem;max-width:420px;margin:1rem;box-shadow:0 10px 30px rgba(0,0,0,.08);text-align:center}}
h1{{font-size:1.4rem}}p{{color:#475569;line-height:1.5}}button{{font-size:1rem;padding:.8rem 1.2rem;border-radius:10px;border:0;margin:.3rem;cursor:pointer}}
.ok{{background:#16a34a;color:#fff}}.non{{background:#e2e8f0}}</style></head>
<body><main><h1>{escape(titre)}</h1><p>{escape(texte)}</p>{boutons}</main></body></html>"""
    )


def retour_paiement(request):
    """Page où le prestataire renvoie le commerçant après le paiement."""
    reference = str(request.GET.get("reference") or "")
    try:
        paiement = confirmer_paiement_en_ligne(reference) if reference else None
    except ErreurPrestataire:
        paiement = PaiementEnLigne.objects.filter(reference=reference).first()
    if paiement is None:
        return _page("Paiement", "Ce paiement est introuvable.")
    if paiement.statut == PaiementEnLigne.Statut.REUSSI:
        return _page("Paiement réussi ✅", "Votre abonnement est prolongé. Vous pouvez fermer cette page et revenir dans Nafa Boutik.")
    if paiement.statut == PaiementEnLigne.Statut.ECHOUE:
        return _page("Paiement non abouti", "Aucun montant n'a été validé. Vous pouvez réessayer depuis Nafa Boutik.")
    return _page("Paiement en cours de vérification", "Revenez dans Nafa Boutik : votre abonnement sera prolongé dès la confirmation.")


@csrf_exempt
def simulateur_paiement(request, reference):
    """Page de paiement factice (développement seulement) : « Payer » ou « Refuser »."""
    if not settings.DEBUG:
        raise Http404
    paiement = PaiementEnLigne.objects.filter(reference=reference, prestataire="simulateur").first()
    if paiement is None:
        raise Http404
    if request.method == "POST" and paiement.statut == PaiementEnLigne.Statut.EN_ATTENTE:
        choix = "reussi" if request.POST.get("choix") == "payer" else "echoue"
        paiement.donnees_brutes = {**(paiement.donnees_brutes or {}), "simulation": choix}
        paiement.save(update_fields=["donnees_brutes", "date_modification"])
        confirmer_paiement_en_ligne(reference)
        return HttpResponseRedirect(paiement.donnees_brutes.get("url_retour") or "/")
    return _page(
        "🧪 Paiement simulé",
        f"{paiement.boutique.nom} — {paiement.montant:.0f} {paiement.devise} "
        f"({paiement.option or paiement.formule}, {paiement.duree_mois} mois), "
        + escape(f"Mobile Money {paiement.numero_payeur}" if paiement.moyen == "mobile_money" else "carte bancaire")
        + ". Aucun argent réel.",
        '<form method="post"><button class="ok" name="choix" value="payer">Payer</button>'
        '<button class="non" name="choix" value="refuser">Refuser</button></form>',
    )
