"""
Logique métier de l'app ventes.
CLAUDE.md : une vente validée crée une sortie de stock par ligne (via
stock.services.appliquer_mouvement) et, si à crédit, une créance client.
Un paiement en espèces crée aussi une entrée dans tresorerie.MouvementCaisse
(voir tresorerie/services.py) ; son annulation crée la sortie compensatoire.
Cahier des charges §8 : numérotation automatique, devise FCFA sans décimales
(montants arrondis à l'unité), bénéfice figé sur le coût au moment de la vente.
"""
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from clients.models import Credit, MouvementCompteClient
from clients.services import solde_compte_client
from core.services import generer_numero_sequentiel
from stock.models import MouvementStock
from stock.services import appliquer_mouvement, destockage_actif, terminer_destockage_si_epuise
from tresorerie.models import ClotureCaisse, MouvementCaisse
from tresorerie.services import enregistrer_mouvement

from .models import LigneVente, Paiement, Vente


def _generer_numero(boutique):
    return generer_numero_sequentiel(boutique, Vente, "VTE")


# --- Vente faite pendant une coupure de courant, saisie après coup ----------
# (décisions du 2026-11-29) : droit de rôle dédié, 7 jours en arrière au plus,
# jamais dans le futur. La vente compte au jour réel dans les rapports et la
# comptabilité ; son numéro suit le jour de saisie. L'argent en espèces entre
# dans la caisse du jour réel tant qu'elle n'a pas été clôturée depuis, sinon
# dans celle du jour de saisie (on ne rouvre jamais une journée clôturée).
DELAI_SAISIE_DIFFEREE = timedelta(days=7)
# Écart d'horloge toléré entre l'appareil et le serveur.
TOLERANCE_HORLOGE = timedelta(minutes=5)


def verifier_date_vente(date_vente, maintenant=None):
    maintenant = maintenant or timezone.now()
    if date_vente > maintenant + TOLERANCE_HORLOGE:
        raise ValidationError("La date de la vente ne peut pas être dans le futur.")
    if date_vente < maintenant - DELAI_SAISIE_DIFFEREE:
        raise ValidationError("Une vente faite pendant une coupure se saisit dans les 7 jours.")


def date_entree_caisse(depot, date_vente):
    """Date de l'entrée d'espèces d'une vente saisie après coup (voir plus haut)."""
    if ClotureCaisse.objects.filter(depot=depot, supprime=False, date_creation__gte=date_vente).exists():
        return None  # journée déjà clôturée : caisse du jour de saisie
    return date_vente


@transaction.atomic
def creer_vente(
    boutique, depot, utilisateur, client, statut,
    lignes_donnees, paiements_donnees, remise_globale=0, date_vente=None,
):
    """`date_vente` : seulement pour une vente faite pendant une coupure,
    saisie après coup (droit vérifié par l'appelant, voir VenteSerializer)."""
    if date_vente is not None:
        verifier_date_vente(date_vente)
    lignes_calculees = []
    total_brut = 0
    for donnee in lignes_donnees:
        variante = donnee["variante"]
        quantite = donnee["quantite"]
        destockage = destockage_actif(variante)
        prix_unitaire = donnee.get("prix_unitaire")
        if prix_unitaire is None:
            prix_unitaire = destockage.prix_destockage if destockage else variante.prix_vente
        remise_ligne = donnee.get("remise") or 0
        sous_total = round(quantite * prix_unitaire - remise_ligne)
        if sous_total < 0:
            raise ValidationError("Une remise de ligne ne peut pas rendre le sous-total négatif.")
        total_brut += sous_total
        lignes_calculees.append({
            "variante": variante,
            "quantite": quantite,
            "prix_unitaire": prix_unitaire,
            "cout_unitaire": variante.prix_achat,
            "remise": remise_ligne,
            "sous_total": sous_total,
            "prix_normal": destockage.prix_normal if destockage else None,
            "destockage": destockage,
        })

    total_net = round(total_brut - remise_globale)
    if total_net < 0:
        raise ValidationError("La remise globale ne peut pas rendre le total négatif.")

    total_paiements = sum(p["montant"] for p in paiements_donnees)
    if total_paiements != total_net:
        raise ValidationError(
            f"La somme des paiements ({total_paiements}) doit être égale au total net ({total_net})."
        )

    montant_compte = sum(p["montant"] for p in paiements_donnees if p["mode"] == Paiement.Mode.COMPTE_CLIENT)
    if montant_compte > 0:
        if client is None:
            raise ValidationError("Choisissez le client dont le compte paie.")
        if montant_compte > solde_compte_client(client):
            raise ValidationError("Le compte du client ne suffit pas.")

    numero = _generer_numero(boutique)
    vente = Vente.objects.create(
        boutique=boutique, depot=depot, client=client, utilisateur=utilisateur,
        numero=numero, total_brut=total_brut, remise=remise_globale, total_net=total_net,
        statut=statut,
        date_vente=date_vente or timezone.now(),
        saisie_differee=date_vente is not None,
    )
    date_caisse = date_entree_caisse(depot, date_vente) if date_vente is not None else None

    for donnee in lignes_calculees:
        LigneVente.objects.create(vente=vente, **donnee)
        appliquer_mouvement(
            donnee["variante"], depot, MouvementStock.Type.SORTIE, donnee["quantite"],
            motif=f"Vente {numero}", utilisateur=utilisateur,
            reference_type="ventes.Vente", reference_id=vente.id,
        )
        if donnee["destockage"]:
            terminer_destockage_si_epuise(donnee["variante"])

    for donnee_paiement in paiements_donnees:
        paiement = Paiement.objects.create(vente=vente, **donnee_paiement)
        if paiement.mode == Paiement.Mode.ESPECES:
            mouvement = enregistrer_mouvement(
                depot, MouvementCaisse.Type.ENTREE, MouvementCaisse.Categorie.VENTE_ESPECES,
                paiement.montant,
                motif=f"Vente {numero}" + (
                    f" du {timezone.localtime(date_vente):%d/%m} (saisie après coupure)" if date_vente else ""
                ),
                utilisateur=utilisateur,
                reference_type="ventes.Paiement", reference_id=paiement.id,
            )
            if date_caisse is not None:
                # date_creation est en auto_now_add : antidatée après coup.
                MouvementCaisse.objects.filter(pk=mouvement.pk).update(date_creation=date_caisse)
        elif paiement.mode == Paiement.Mode.COMPTE_CLIENT:
            MouvementCompteClient.objects.create(
                client=client, type=MouvementCompteClient.Type.UTILISATION, montant=paiement.montant,
                vente=vente, depot=depot, utilisateur=utilisateur, motif=f"Vente {numero}",
            )

    if statut == Vente.Statut.CREDIT:
        montant_credit = sum(
            p["montant"] for p in paiements_donnees if p["mode"] == Paiement.Mode.CREDIT
        )
        if montant_credit > 0:
            Credit.objects.create(
                client=client, vente=vente, montant=montant_credit, solde=montant_credit,
            )

    return vente


@transaction.atomic
def annuler_vente(vente, utilisateur):
    if vente.statut == Vente.Statut.ANNULEE:
        raise ValidationError("Cette vente est déjà annulée.")

    for ligne in vente.lignes.all():
        appliquer_mouvement(
            ligne.variante, vente.depot, MouvementStock.Type.ENTREE, ligne.quantite,
            motif=f"Annulation vente {vente.numero}", utilisateur=utilisateur,
            reference_type="ventes.Vente", reference_id=vente.id,
        )

    for paiement in vente.paiements.filter(mode=Paiement.Mode.ESPECES):
        # Seul l'argent réellement entré en caisse en ressort : une vente
        # antérieure à la Trésorerie n'a pas d'entrée, rien à retirer.
        if not MouvementCaisse.objects.filter(
            type=MouvementCaisse.Type.ENTREE, reference_type="ventes.Paiement", reference_id=paiement.id,
            supprime=False,
        ).exists():
            continue
        enregistrer_mouvement(
            vente.depot, MouvementCaisse.Type.SORTIE, MouvementCaisse.Categorie.VENTE_ESPECES,
            paiement.montant, motif=f"Annulation vente {vente.numero}", utilisateur=utilisateur,
            reference_type="ventes.Vente", reference_id=vente.id,
        )

    montant_compte = sum(p.montant for p in vente.paiements.filter(mode=Paiement.Mode.COMPTE_CLIENT))
    if montant_compte > 0 and vente.client_id:
        MouvementCompteClient.objects.create(
            client=vente.client, type=MouvementCompteClient.Type.ANNULATION, montant=montant_compte,
            vente=vente, depot=vente.depot, utilisateur=utilisateur, motif=f"Annulation vente {vente.numero}",
        )

    for credit in Credit.objects.filter(vente=vente):
        credit.montant_paye = credit.montant
        credit.solde = 0
        credit.statut = Credit.Statut.SOLDE
        credit.save(update_fields=["montant_paye", "solde", "statut", "date_modification"])

    vente.statut = Vente.Statut.ANNULEE
    vente.save(update_fields=["statut", "date_modification"])
    return vente
