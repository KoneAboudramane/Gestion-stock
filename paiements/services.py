"""
Logique métier de l'app paiements : initier une transaction mobile money pour
un ventes.Paiement existant. Ne crée jamais le Paiement lui-même (déjà créé
par ventes/services.py::creer_vente) — se contente de tracer la tentative
auprès du prestataire simulé.
"""
from django.db import transaction

from .adaptateurs import obtenir_adaptateur
from .models import TransactionMobileMoney


@transaction.atomic
def initier_paiement_mobile_money(paiement, fournisseur, numero_telephone):
    adaptateur = obtenir_adaptateur(fournisseur)
    resultat = adaptateur.initier(numero_telephone, paiement.montant)

    return TransactionMobileMoney.objects.create(
        paiement=paiement,
        fournisseur=fournisseur,
        numero_telephone=numero_telephone,
        montant=paiement.montant,
        statut=resultat["statut"],
        reference_externe=resultat["reference_externe"],
        donnees_brutes=resultat["donnees_brutes"],
    )


# --- Paiement en ligne de l'abonnement ----------------------------------------------

def _services_comptes():
    from comptes import services

    return services


def paiement_en_ligne_disponible(boutique):
    """Ce que l'appli doit savoir pour afficher (ou non) le bouton « Payer en ligne »."""
    from .prestataires import prestataire_actif

    prestataire = prestataire_actif()
    return {
        "disponible": prestataire is not None and bool(_services_comptes().grille_tarifs(boutique.devise_abonnement)),
        "prestataire": prestataire.code if prestataire else "",
        "simulation": bool(prestataire and prestataire.code == "simulateur"),
        "devise": boutique.devise_abonnement,
    }


def creer_paiement_en_ligne(
    boutique, demandeur, duree_mois, formule="", option="", url_base="", moyen="mobile_money", numero=""
):
    """
    Ouvre un paiement chez le prestataire actif. Le montant vient de la grille
    du serveur (devise du pays de la boutique), jamais de l'appli.
    """
    from uuid import uuid4

    from django.core.exceptions import ValidationError

    from .models import PaiementEnLigne
    from .prestataires import prestataire_actif

    prestataire = prestataire_actif()
    if prestataire is None:
        raise ValidationError("Le paiement en ligne n'est pas encore ouvert.")
    devise = boutique.devise_abonnement
    montant = _services_comptes().prix_officiel(devise, duree_mois, formule=formule, option=option)
    if not montant:
        raise ValidationError("Aucun tarif n'est fixé pour ce choix. Contactez-nous par WhatsApp.")

    paiement = PaiementEnLigne.objects.create(
        boutique=boutique,
        demandeur=demandeur,
        formule="" if option else formule,
        option=option,
        duree_mois=duree_mois,
        montant=montant,
        devise=devise,
        prestataire=prestataire.code,
        moyen=moyen,
        numero_payeur=numero if moyen == "mobile_money" else "",
        # Lettres et chiffres seulement (exigence des prestataires).
        reference=f"NB{uuid4().hex[:18].upper()}",
    )
    url_retour = f"{url_base}/api/paiements/retour/?reference={paiement.reference}"
    url_notification = f"{url_base}/api/paiements/notification/{prestataire.code}/"
    url, reference_prestataire, donnees = prestataire.creer(paiement, url_retour, url_notification)
    paiement.url_paiement = url
    paiement.reference_prestataire = reference_prestataire or ""
    paiement.donnees_brutes = donnees
    paiement.save(update_fields=["url_paiement", "reference_prestataire", "donnees_brutes", "date_modification"])
    return paiement


def confirmer_paiement_en_ligne(reference):
    """
    Demande au prestataire l'état réel du paiement et, s'il est réussi,
    inscrit la période au registre — une seule fois, même si la notification
    et l'appli arrivent en même temps (verrou sur la ligne).
    """
    from django.db import transaction
    from django.utils import timezone

    from comptes.models import PaiementAbonnement

    from .models import PaiementEnLigne
    from .prestataires import PRESTATAIRES

    with transaction.atomic():
        paiement = PaiementEnLigne.objects.select_for_update().select_related("boutique").filter(reference=reference).first()
        if paiement is None or paiement.statut != PaiementEnLigne.Statut.EN_ATTENTE:
            return paiement
        prestataire = PRESTATAIRES.get(paiement.prestataire)
        if prestataire is None or not prestataire.est_configure():
            return paiement
        statut, reference_prestataire, message, donnees = prestataire.verifier(paiement)
        paiement.reference_prestataire = reference_prestataire or paiement.reference_prestataire
        paiement.message = (message or "")[:255]
        paiement.donnees_brutes = donnees
        if statut == "reussi":
            paiement.statut = PaiementEnLigne.Statut.REUSSI
            paiement.date_confirmation = timezone.now()
            paiement.paiement_abonnement = _services_comptes().inscrire_periode_payee(
                paiement.boutique, paiement.formule or paiement.boutique.formule, paiement.option,
                paiement.duree_mois, paiement.montant, PaiementAbonnement.Mode.EN_LIGNE, paiement.reference,
                f"Payé en ligne ({prestataire.libelle}, {paiement.duree_mois} mois, {paiement.montant} {paiement.devise})",
            )
        elif statut == "echoue":
            paiement.statut = PaiementEnLigne.Statut.ECHOUE
        paiement.save()
    return paiement
