"""Paiement en ligne de l'abonnement : tarifs par devise, simulateur, confirmation unique, droits."""
from decimal import Decimal
from unittest import mock

from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from comptes.models import GrilleTarifaire, PaiementAbonnement, ReglagesPlateforme
from comptes.services import grille_tarifs, inscrire_boutique, prix_officiel

from .models import PaiementEnLigne
from .services import confirmer_paiement_en_ligne


def creer_boutique(pays="CI", username="patron"):
    boutique, patron = inscrire_boutique(
        {"nom": f"Boutique {username}", "pays": pays},
        {"username": username, "password": "MotDePasse!2026", "email": f"{username}@exemple.com"},
    )
    return boutique, patron


class TarifsParDeviseTests(APITestCase):
    def setUp(self):
        reglages = ReglagesPlateforme.obtenir()
        reglages.prix_mensuel_essentiel = Decimal("5000")
        reglages.remise_12_mois = Decimal("20")
        reglages.save()

    def test_xof_lit_les_reglages_et_les_autres_devises_leur_grille(self):
        self.assertEqual(prix_officiel("XOF", 12, formule="essentiel"), Decimal("48000"))
        self.assertEqual(grille_tarifs("XAF"), [])  # pas de grille : pas de tarif
        GrilleTarifaire.objects.create(devise="XAF", prix_mensuel_essentiel=Decimal("6000"))
        self.assertEqual(prix_officiel("XAF", 12, formule="essentiel"), Decimal("57600"))  # remise commune

    def test_devise_suit_le_pays_de_la_boutique(self):
        boutique, _ = creer_boutique(pays="CM")
        self.assertEqual(boutique.devise_abonnement, "XAF")
        boutique_ci, _ = creer_boutique(pays="CI", username="autre")
        self.assertEqual(boutique_ci.devise_abonnement, "XOF")


@override_settings(DEBUG=True)
class PaiementSimuleTests(APITestCase):
    def setUp(self):
        reglages = ReglagesPlateforme.obtenir()
        reglages.prix_mensuel_essentiel = Decimal("5000")
        reglages.save()
        self.boutique, self.patron = creer_boutique()
        self.client.force_authenticate(self.patron)

    def _ouvrir(self, **corps):
        return self.client.post(reverse("paiement-abonnement"), {"formule": "essentiel", "duree_mois": 3, "numero": "07 00 00 00 01", **corps}, format="json")

    def test_numero_mobile_money_obligatoire_mais_pas_pour_la_carte(self):
        self.assertEqual(self._ouvrir(numero="").status_code, 400)
        r = self._ouvrir(numero="", moyen="carte")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual((r.data["moyen"], r.data["numero_payeur"]), ("carte", ""))
        r = self._ouvrir(numero="+225 07 11 22 33 44")
        self.assertEqual((r.data["moyen"], r.data["numero_payeur"]), ("mobile_money", "+2250711223344"))
        # Le téléphone du patron sert à pré-remplir le champ.
        self.assertIn("telephone_payeur", self.client.get(reverse("paiement-abonnement")).data)

    def test_parcours_complet_prolonge_une_seule_fois(self):
        self.assertTrue(self.client.get(reverse("paiement-abonnement")).data["simulation"])
        r = self._ouvrir(montant="1")  # un montant envoyé par l'appli est ignoré
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(Decimal(r.data["montant"]), Decimal("15000"))
        reference = r.data["reference"]

        page = self.client.post(f"/api/paiements/simulateur/{reference}/", {"choix": "payer"})
        self.assertEqual(page.status_code, 302)
        paiement = PaiementEnLigne.objects.get(reference=reference)
        self.assertEqual(paiement.statut, "reussi")
        self.assertEqual(PaiementAbonnement.objects.filter(reference=reference, mode="en_ligne").count(), 1)

        # Notification en double + l'appli qui relit l'état : rien n'est inscrit une 2e fois.
        self.client.post(reverse("paiement-notification", args=["simulateur"]), {"cpm_trans_id": reference})
        self.client.get(reverse("paiement-abonnement-statut", args=[reference]))
        confirmer_paiement_en_ligne(reference)
        self.assertEqual(PaiementAbonnement.objects.filter(reference=reference).count(), 1)

    def test_paiement_refuse_ne_prolonge_pas(self):
        reference = self._ouvrir().data["reference"]
        self.client.post(f"/api/paiements/simulateur/{reference}/", {"choix": "refuser"})
        self.assertEqual(PaiementEnLigne.objects.get(reference=reference).statut, "echoue")
        self.assertFalse(PaiementAbonnement.objects.filter(reference=reference).exists())

    def test_sans_tarif_refuse(self):
        r = self._ouvrir(formule="pro")  # prix Pro non saisi
        self.assertEqual(r.status_code, 400)

    def test_vendeur_refuse_gerant_tresorerie_accepte(self):
        from comptes.models import Role, Utilisateur

        vendeur = Utilisateur.objects.create_user(
            "caissier1", password="MotDePasse!2026", boutique=self.boutique, role=Role.objects.get(boutique=self.boutique, nom="Caissier")
        )
        self.client.force_authenticate(vendeur)
        self.assertEqual(self._ouvrir().status_code, 403)
        gerant = Utilisateur.objects.create_user(
            "gerant1", password="MotDePasse!2026", boutique=self.boutique, role=Role.objects.get(boutique=self.boutique, nom="Gérant")
        )
        self.client.force_authenticate(gerant)
        self.assertEqual(self._ouvrir().status_code, 201)

    def test_autre_boutique_ne_voit_pas_le_paiement(self):
        reference = self._ouvrir().data["reference"]
        _, autre = creer_boutique(username="autre")
        self.client.force_authenticate(autre)
        self.assertEqual(self.client.get(reverse("paiement-abonnement-statut", args=[reference])).status_code, 404)


@override_settings(DEBUG=False)
class ProductionTests(APITestCase):
    def setUp(self):
        reglages = ReglagesPlateforme.obtenir()
        reglages.prix_mensuel_essentiel = Decimal("5000")
        reglages.save()
        self.boutique, self.patron = creer_boutique()
        self.client.force_authenticate(self.patron)

    def test_bouton_cache_sans_cinetpay_et_simulateur_ferme(self):
        self.assertFalse(self.client.get(reverse("paiement-abonnement")).data["disponible"])
        r = self.client.post(reverse("paiement-abonnement"), {"formule": "essentiel", "duree_mois": 1, "numero": "0700000001"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.client.get("/api/paiements/simulateur/NBX/").status_code, 404)

    @override_settings(CINETPAY_APIKEY="cle", CINETPAY_SITE_ID="site")
    def test_cinetpay_montant_different_pas_de_prolongation(self):
        reglages = ReglagesPlateforme.obtenir()
        reglages.paiement_en_ligne_actif = True
        reglages.save()
        creation = {"code": "201", "data": {"payment_url": "https://paiement.exemple/x", "payment_token": "t"}}
        with mock.patch("paiements.prestataires.CinetPay._poster", return_value=creation) as poster:
            r = self.client.post(reverse("paiement-abonnement"), {"formule": "essentiel", "duree_mois": 1, "numero": "0700000001"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        envoye = poster.call_args.args[1]
        self.assertEqual((envoye["customer_phone_number"], envoye["channels"]), ("0700000001", "MOBILE_MONEY"))
        reference = r.data["reference"]
        verification = {"code": "00", "data": {"status": "ACCEPTED", "amount": "100", "currency": "XOF"}}
        with mock.patch("paiements.prestataires.CinetPay._poster", return_value=verification):
            confirmer_paiement_en_ligne(reference)
        self.assertEqual(PaiementEnLigne.objects.get(reference=reference).statut, "en_attente")
        verification["data"]["amount"] = "5000"
        with mock.patch("paiements.prestataires.CinetPay._poster", return_value=verification):
            confirmer_paiement_en_ligne(reference)
        self.assertEqual(PaiementEnLigne.objects.get(reference=reference).statut, "reussi")
        self.assertEqual(PaiementAbonnement.objects.filter(reference=reference).count(), 1)
