"""
Réinitialisation d'une boutique (docs/plan_reinitialisation_boutique.md).

Le Patron réinitialise sur son poste, même hors ligne : le poste s'efface,
passe à la génération suivante et transmet la réinitialisation au serveur à
sa prochaine synchro (POST sync/reinitialiser/). Le serveur s'efface à son
tour et adopte la génération reçue. Tout appareil qui synchronise ensuite avec
une autre génération est refusé (409 « boutique_reinitialisee ») : il
s'efface et recharge tout.

Deux niveaux :
- « activite » : tout ce qui s'est passé (ventes, achats, stock, caisse,
  crédits, comptabilité…). Articles, clients, fournisseurs, dépôts, employés et
  réglages restent.
- « tout » : la boutique comme neuve. Ne restent que la boutique (infos, logo,
  abonnement, options), ses comptes Patron, les 3 rôles de base, un dépôt et
  le réglage `code_activation`.

Suppressions réelles (pas de soft delete) : les appareils ne les apprennent
pas par le pull, ils s'effacent eux-mêmes à cause de la génération.
"""
from django.apps import apps
from django.db import transaction
from django.utils import timezone

from . import registre

NIVEAU_ACTIVITE = "activite"
NIVEAU_TOUT = "tout"
NIVEAUX = (NIVEAU_ACTIVITE, NIVEAU_TOUT)

# Le référentiel de la boutique : gardé par « activite », effacé par « tout ».
TABLES_REFERENTIEL = {
    "catalogue.Categorie",
    "catalogue.Unite",
    "catalogue.Produit",
    "catalogue.Attribut",
    "catalogue.ValeurAttribut",
    "catalogue.Variante",
    "catalogue.VarianteValeur",
    "catalogue.LigneRecette",
    "stock.Depot",
    "clients.Client",
    "fournisseurs.Fournisseur",
    "configuration.Parametre",
}

# Réglages qui appartiennent à l'abonnement, pas à la boutique : jamais effacés.
PARAMETRES_CONSERVES = {"code_activation"}


class ReinitialisationRefusee(Exception):
    """La génération demandée n'est pas plus récente que celle du serveur."""


def _depot_a_garder(boutique, depot_conserve_id):
    Depot = apps.get_model("stock", "Depot")
    depots = Depot.objects.filter(boutique=boutique)
    if depot_conserve_id:
        depot = depots.filter(pk=depot_conserve_id).first()
        if depot is not None:
            return depot
    return depots.filter(supprime=False).order_by("date_creation").first() or depots.order_by("date_creation").first()


def effacer_donnees(boutique, niveau, depot_conserve_id=None):
    """Efface les données de la boutique selon le niveau. Renvoie le nombre supprimé par type."""
    if niveau not in NIVEAUX:
        raise ValueError(f"Niveau de réinitialisation inconnu : {niveau}")
    tout = niveau == NIVEAU_TOUT
    compteurs = {}

    def supprimer(label, queryset):
        nombre = queryset.delete()[0]
        if nombre:
            compteurs[label] = compteurs.get(label, 0) + nombre

    def modele(label):
        return apps.get_model(label)

    depot_garde = _depot_a_garder(boutique, depot_conserve_id) if tout else None

    with transaction.atomic():
        # D'abord ce qui porte des FK PROTECT (Depot, Variante, Client, Fournisseur,
        # exercices/journaux/comptes comptables), voir comptes/services.py::supprimer_boutique_definitivement.
        supprimer("ventes.Vente", modele("ventes.Vente").objects.filter(boutique=boutique))
        supprimer("ventes.CommandeClient", modele("ventes.CommandeClient").objects.filter(boutique=boutique))
        supprimer("achats.CommandeAchat", modele("achats.CommandeAchat").objects.filter(boutique=boutique))
        supprimer(
            "comptabilite.EcritureComptable",
            modele("comptabilite.EcritureComptable").objects.filter(boutique=boutique),
        )
        supprimer("stock.PerteStock", modele("stock.PerteStock").objects.filter(depot__boutique=boutique))
        supprimer("stock.Detaillage", modele("stock.Detaillage").objects.filter(depot__boutique=boutique))
        supprimer(
            "stock.Destockage",
            modele("stock.Destockage").objects.filter(variante__produit__boutique=boutique),
        )

        # Le reste du registre de synchro, enfants avant parents.
        for entree in reversed(registre.REGISTRE):
            if entree.table == "comptes.Boutique":
                continue
            if entree.table in TABLES_REFERENTIEL and not tout:
                continue
            queryset = entree.modele().objects.filter(**{entree.chemin_boutique: boutique})
            if entree.table == "stock.Depot" and depot_garde is not None:
                queryset = queryset.exclude(pk=depot_garde.pk)
            if entree.table == "configuration.Parametre":
                queryset = queryset.exclude(cle__in=PARAMETRES_CONSERVES)
            supprimer(entree.table, queryset)

        # Hors registre : stock calculé, comptabilité calculée par le serveur, journal de synchro.
        supprimer("stock.Stock", modele("stock.Stock").objects.filter(depot__boutique=boutique))
        supprimer(
            "comptabilite.ExerciceComptable",
            modele("comptabilite.ExerciceComptable").objects.filter(boutique=boutique),
        )
        if tout:
            # Recréés à la demande (comptabilite/services.py, get_or_create).
            supprimer(
                "comptabilite.JournalComptable",
                modele("comptabilite.JournalComptable").objects.filter(boutique=boutique),
            )
            supprimer(
                "comptabilite.CompteComptable",
                modele("comptabilite.CompteComptable").objects.filter(boutique=boutique),
            )
        supprimer("synchronisation.JournalSync", modele("synchronisation.JournalSync").objects.filter(boutique=boutique))

        if tout:
            from comptes.services import ROLES_PAR_DEFAUT

            Utilisateur = modele("comptes.Utilisateur")
            supprimer(
                "comptes.Utilisateur",
                Utilisateur.objects.filter(boutique=boutique, is_staff=False, is_superuser=False).exclude(
                    role__nom="Patron"
                ),
            )
            supprimer(
                "comptes.Role",
                modele("comptes.Role").objects.filter(boutique=boutique).exclude(nom__in=list(ROLES_PAR_DEFAUT)),
            )
    return compteurs


def reinitialiser_boutique(boutique, niveau, generation, appareil="", date=None, depot_conserve_id=None):
    """
    Applique sur le serveur une réinitialisation faite sur un poste.

    `generation` est la nouvelle génération du poste. Renvoie (deja_faite, compteurs).
    Refusée si le serveur a déjà une génération égale ou plus récente, sauf
    renvoi de la même réinitialisation par le même poste (réponse perdue).
    """
    with transaction.atomic():
        Boutique = apps.get_model("comptes", "Boutique")
        boutique = Boutique.objects.select_for_update().get(pk=boutique.pk)
        if generation <= boutique.generation_donnees:
            if (
                generation == boutique.generation_donnees
                and appareil
                and appareil == boutique.reinitialisation_appareil
            ):
                return True, {}
            raise ReinitialisationRefusee(boutique.generation_donnees)
        compteurs = effacer_donnees(boutique, niveau, depot_conserve_id)
        boutique.generation_donnees = generation
        boutique.date_reinitialisation = date or timezone.now()
        boutique.reinitialisation_appareil = appareil or ""
        boutique.save(
            update_fields=["generation_donnees", "date_reinitialisation", "reinitialisation_appareil", "date_modification"]
        )
    return False, compteurs
