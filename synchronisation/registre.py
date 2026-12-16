"""
Registre déclaratif des tables synchronisables, dans l'ordre imposé par le
cahier des charges §9.2 (parent avant enfant).

`stock.Stock` est volontairement absent : recalculé à partir des
`MouvementStock`, jamais synchronisé directement (§9.3). De même, la
trésorerie n'a pas de table de solde à exclure : `tresorerie.solde_caisse()`
est un agrégat pur sur `MouvementCaisse`, jamais stocké. `catalogue.VarianteValeur`
a sa propre entrée (le moteur générique n'itère que les champs concrets du
modèle réel : `valeur_attribut_ids` de l'API interactive est un concept du
serializer, pas un champ de `Variante`, donc ne peut pas être synchronisé de
façon imbriquée). `comptes.Utilisateur`/`Role`/`JournalSync` restent hors
registre (flux dédiés / usage interne).
"""
from dataclasses import dataclass

from django.apps import apps


@dataclass(frozen=True)
class EntreeRegistre:
    app_label: str
    nom_modele: str
    chemin_boutique: str
    ajout_seul: bool = False
    # Champs que le push générique ne doit jamais laisser un client écraser,
    # même sur "son propre" enregistrement (ex. Boutique.synchro_autorisee :
    # géré uniquement depuis l'admin Django, voir services.py::_assigner_champs).
    champs_proteges: frozenset = frozenset()

    @property
    def table(self):
        return f"{self.app_label}.{self.nom_modele}"

    def modele(self):
        return apps.get_model(self.app_label, self.nom_modele)


REGISTRE = [
    EntreeRegistre(
        "comptes", "Boutique", "__self__",
        champs_proteges=frozenset(
            {
                "actif", "date_expiration_abonnement", "formule", "synchro_autorisee",
                "date_derniere_sauvegarde", "reseau_autorise", "appli_mobile_autorisee",
                "essai_formule", "essai_fin",
                "option_en_ligne_fin", "option_en_ligne_suit", "option_en_ligne_offerte",
                "option_reseau_fin", "option_reseau_suit", "option_mobile_fin", "option_mobile_suit",
                "generation_donnees", "date_reinitialisation", "reinitialisation_appareil",
                "pays",
            }
        ),
    ),
    EntreeRegistre("catalogue", "Categorie", "boutique"),
    EntreeRegistre("catalogue", "Unite", "boutique"),
    EntreeRegistre("catalogue", "Produit", "boutique"),
    EntreeRegistre("catalogue", "Attribut", "boutique"),
    EntreeRegistre("catalogue", "ValeurAttribut", "attribut__boutique"),
    EntreeRegistre("catalogue", "Variante", "produit__boutique"),
    EntreeRegistre("catalogue", "VarianteValeur", "variante__produit__boutique"),
    EntreeRegistre("catalogue", "LigneRecette", "variante__produit__boutique"),
    EntreeRegistre("stock", "Depot", "boutique"),
    EntreeRegistre("clients", "Client", "boutique"),
    EntreeRegistre("fournisseurs", "Fournisseur", "boutique"),
    EntreeRegistre("stock", "OperationDestockage", "boutique"),
    EntreeRegistre("stock", "Destockage", "variante__produit__boutique"),
    EntreeRegistre("ventes", "CommandeClient", "boutique"),
    EntreeRegistre("ventes", "LigneCommandeClient", "commande__boutique"),
    EntreeRegistre("ventes", "Vente", "boutique"),
    EntreeRegistre("achats", "CommandeAchat", "boutique"),
    EntreeRegistre("ventes", "LigneVente", "vente__boutique"),
    EntreeRegistre("ventes", "Paiement", "vente__boutique"),
    EntreeRegistre("achats", "LigneAchat", "commande__boutique"),
    EntreeRegistre("achats", "EvenementCommande", "commande__boutique", ajout_seul=True),
    EntreeRegistre("achats", "Reception", "commande__boutique"),
    EntreeRegistre("achats", "RetourFournisseur", "commande__boutique", ajout_seul=True),
    EntreeRegistre("achats", "LigneRetourFournisseur", "retour__commande__boutique", ajout_seul=True),
    EntreeRegistre("stock", "MouvementStock", "depot__boutique", ajout_seul=True),
    EntreeRegistre("stock", "TransfertStock", "depot_source__boutique", ajout_seul=True),
    EntreeRegistre("stock", "PerteStock", "depot__boutique"),
    EntreeRegistre("stock", "Detaillage", "depot__boutique"),
    EntreeRegistre("stock", "ReleveDormants", "boutique", ajout_seul=True),
    EntreeRegistre("stock", "Inventaire", "boutique"),
    EntreeRegistre("stock", "LigneInventaire", "inventaire__boutique"),
    EntreeRegistre("clients", "Credit", "client__boutique"),
    EntreeRegistre("clients", "EcheanceCredit", "credit__client__boutique"),
    EntreeRegistre("clients", "PaiementCredit", "credit__client__boutique"),
    EntreeRegistre("fournisseurs", "DetteFournisseur", "fournisseur__boutique"),
    EntreeRegistre("fournisseurs", "EcheanceDette", "dette__fournisseur__boutique"),
    EntreeRegistre("fournisseurs", "PaiementDetteFournisseur", "dette__fournisseur__boutique"),
    EntreeRegistre("clients", "MouvementCompteClient", "client__boutique", ajout_seul=True),
    EntreeRegistre("fournisseurs", "MouvementCompteFournisseur", "fournisseur__boutique", ajout_seul=True),
    EntreeRegistre("tresorerie", "Depense", "depot__boutique", ajout_seul=True),
    EntreeRegistre("tresorerie", "Transfert", "depot__boutique", ajout_seul=True),
    EntreeRegistre("tresorerie", "ClotureCaisse", "depot__boutique", ajout_seul=True),
    EntreeRegistre("tresorerie", "MouvementCaisse", "depot__boutique", ajout_seul=True),
    EntreeRegistre("paiements", "TransactionMobileMoney", "paiement__vente__boutique"),
    EntreeRegistre("notifications", "Notification", "boutique"),
    EntreeRegistre("notifications", "Message", "boutique"),
    EntreeRegistre("configuration", "Parametre", "boutique"),
]

_PAR_TABLE = {entree.table: entree for entree in REGISTRE}


def resoudre(table):
    return _PAR_TABLE.get(table)


def pour_pull():
    return REGISTRE
