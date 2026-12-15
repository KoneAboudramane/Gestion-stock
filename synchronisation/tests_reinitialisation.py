"""Réinitialisation de boutique (docs/plan_reinitialisation_boutique.md), côté serveur."""
from decimal import Decimal

from django.urls import reverse
from rest_framework.test import APITestCase

from catalogue.models import Produit, Unite, Variante
from clients.models import Client
from comptes.models import Boutique, Role, Utilisateur
from comptes.services import inscrire_boutique
from configuration.models import Parametre
from stock.models import Depot, MouvementStock, Stock
from ventes.models import LigneVente, Vente


class ReinitialisationTests(APITestCase):
    def setUp(self):
        self.boutique, self.patron = inscrire_boutique(
            {"nom": "Boutique A"}, {"username": "patronA", "password": "UnMotDePasseSolide123"}
        )
        self.boutique.synchro_autorisee = True
        self.boutique.option_en_ligne_offerte = True
        self.boutique.save(update_fields=["synchro_autorisee", "option_en_ligne_offerte"])
        self.client.force_authenticate(user=self.patron)

        self.depot1 = Depot.objects.create(boutique=self.boutique, nom="Magasin")
        self.depot2 = Depot.objects.create(boutique=self.boutique, nom="Entrepôt")
        self.produit = Produit.objects.create(boutique=self.boutique, nom="Riz")
        self.variante = Variante.objects.create(produit=self.produit, prix_achat=100, prix_vente=150)
        self.client_boutique = Client.objects.create(boutique=self.boutique, nom="Awa")
        vente = Vente.objects.create(
            boutique=self.boutique, depot=self.depot1, client=self.client_boutique, total_net=150
        )
        LigneVente.objects.create(vente=vente, variante=self.variante, quantite=1, prix_unitaire=150, sous_total=150)
        MouvementStock.objects.create(variante=self.variante, depot=self.depot1, type="entree", quantite=10)
        Stock.objects.create(variante=self.variante, depot=self.depot1, quantite=10)
        Parametre.objects.create(boutique=self.boutique, cle="fabrication_propre", valeur="1")
        Parametre.objects.create(boutique=self.boutique, cle="code_activation", valeur="ABC")

        roles = {r.nom: r for r in Role.objects.filter(boutique=self.boutique)}
        self.caissier = Utilisateur.objects.create(
            username="caissierA", boutique=self.boutique, role=roles["Caissier"]
        )
        self.role_perso = Role.objects.create(boutique=self.boutique, nom="Vendeur du soir", permissions={})

        # Autre boutique : ne doit jamais être touchée.
        self.autre, _ = inscrire_boutique(
            {"nom": "Boutique B"}, {"username": "patronB", "password": "UnMotDePasseSolide123"}
        )
        self.depot_autre = Depot.objects.create(boutique=self.autre, nom="B")
        Vente.objects.create(boutique=self.autre, depot=self.depot_autre, total_net=10)

    def reinitialiser(self, niveau, generation=1, appareil="poste-1", **extra):
        return self.client.post(
            reverse("sync-reinitialiser"),
            {"niveau": niveau, "generation": generation, "appareil": appareil, **extra},
            format="json",
        )

    def test_effacer_activite_garde_le_referentiel(self):
        reponse = self.reinitialiser("activite")
        self.assertEqual(reponse.status_code, 200, reponse.data)
        self.assertFalse(Vente.objects.filter(boutique=self.boutique).exists())
        self.assertFalse(MouvementStock.objects.filter(depot__boutique=self.boutique).exists())
        self.assertFalse(Stock.objects.filter(depot__boutique=self.boutique).exists())
        self.assertTrue(Produit.objects.filter(pk=self.produit.pk).exists())
        self.assertTrue(Variante.objects.filter(pk=self.variante.pk).exists())
        self.assertTrue(Client.objects.filter(pk=self.client_boutique.pk).exists())
        self.assertEqual(Depot.objects.filter(boutique=self.boutique).count(), 2)
        self.assertTrue(Utilisateur.objects.filter(pk=self.caissier.pk).exists())
        self.assertTrue(Parametre.objects.filter(boutique=self.boutique, cle="fabrication_propre").exists())
        self.boutique.refresh_from_db()
        self.assertEqual(self.boutique.generation_donnees, 1)
        # L'autre boutique est intacte.
        self.assertTrue(Vente.objects.filter(boutique=self.autre).exists())

    def test_tout_effacer_ne_garde_que_le_patron_un_depot_et_l_abonnement(self):
        reponse = self.reinitialiser("tout", depot_conserve=str(self.depot2.pk))
        self.assertEqual(reponse.status_code, 200, reponse.data)
        self.assertFalse(Produit.objects.filter(boutique=self.boutique).exists())
        self.assertFalse(Unite.objects.filter(boutique=self.boutique).exists())
        self.assertFalse(Client.objects.filter(boutique=self.boutique).exists())
        self.assertEqual(list(Depot.objects.filter(boutique=self.boutique)), [self.depot2])
        self.assertFalse(Utilisateur.objects.filter(pk=self.caissier.pk).exists())
        self.assertTrue(Utilisateur.objects.filter(pk=self.patron.pk).exists())
        self.assertEqual(
            set(Role.objects.filter(boutique=self.boutique).values_list("nom", flat=True)),
            {"Patron", "Gérant", "Caissier"},
        )
        self.assertEqual(
            list(Parametre.objects.filter(boutique=self.boutique).values_list("cle", flat=True)), ["code_activation"]
        )
        self.boutique.refresh_from_db()
        self.assertTrue(self.boutique.synchro_autorisee)
        self.assertTrue(self.boutique.option_en_ligne_offerte)
        self.assertTrue(Boutique.objects.filter(pk=self.autre.pk).exists())
        self.assertEqual(Depot.objects.filter(boutique=self.autre).count(), 1)

    def test_tout_effacer_sans_depot_indique_garde_le_plus_ancien(self):
        premier = Depot.objects.filter(boutique=self.boutique).order_by("date_creation").first()
        self.reinitialiser("tout")
        self.assertEqual(list(Depot.objects.filter(boutique=self.boutique)), [premier])

    def test_reservee_au_patron(self):
        self.client.force_authenticate(user=self.caissier)
        reponse = self.reinitialiser("activite")
        self.assertEqual(reponse.status_code, 403)
        self.assertTrue(Vente.objects.filter(boutique=self.boutique).exists())

    def test_renvoi_par_le_meme_poste_n_efface_pas_deux_fois(self):
        self.reinitialiser("activite")
        Vente.objects.create(boutique=self.boutique, depot=self.depot1, total_net=5)  # vendue après
        reponse = self.reinitialiser("activite")
        self.assertEqual(reponse.status_code, 200)
        self.assertTrue(reponse.data["deja_faite"])
        self.assertEqual(Vente.objects.filter(boutique=self.boutique).count(), 1)

    def test_generation_depassee_est_refusee(self):
        self.reinitialiser("activite", generation=2, appareil="poste-1")
        reponse = self.reinitialiser("tout", generation=2, appareil="poste-2")
        self.assertEqual(reponse.status_code, 409)
        self.assertEqual(reponse.data["code"], "boutique_reinitialisee")
        self.assertTrue(Produit.objects.filter(pk=self.produit.pk).exists())

    def test_appareil_en_retard_est_refuse_au_push_et_au_pull(self):
        self.reinitialiser("activite")
        push = self.client.post(reverse("sync-push"), {"changements": [], "generation": 0}, format="json")
        self.assertEqual(push.status_code, 409)
        pull = self.client.get(reverse("sync-pull"))  # ancienne version : pas de génération
        self.assertEqual(pull.status_code, 409)
        self.assertEqual(pull.data["generation"], 1)

    def test_appareil_a_jour_synchronise_normalement(self):
        self.reinitialiser("activite")
        pull = self.client.get(reverse("sync-pull"), {"generation": 1})
        self.assertEqual(pull.status_code, 200)
        self.assertEqual(pull.data["generation"], 1)
        push = self.client.post(reverse("sync-push"), {"changements": [], "generation": 1}, format="json")
        self.assertEqual(push.status_code, 200)

    def test_le_push_ne_peut_pas_changer_la_generation(self):
        reponse = self.client.post(
            reverse("sync-push"),
            {
                "generation": 0,
                "changements": [
                    {
                        "table": "comptes.Boutique", "action": "modifie",
                        "enregistrement_id": str(self.boutique.pk),
                        "donnees": {"nom": "Boutique A", "generation_donnees": 7, "date_modification": "2099-01-01T00:00:00"},
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(reponse.status_code, 200)
        self.boutique.refresh_from_db()
        self.assertEqual(self.boutique.generation_donnees, 0)

    def test_niveau_inconnu_refuse(self):
        self.assertEqual(self.reinitialiser("presque").status_code, 400)
        self.assertEqual(Decimal(Vente.objects.filter(boutique=self.boutique).count()), 1)
