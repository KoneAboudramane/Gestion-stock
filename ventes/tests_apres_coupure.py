"""
Vente faite pendant une coupure de courant, saisie après coup (décisions du
2026-11-29) : droit dédié (le patron l'a toujours), 7 jours au plus, jamais dans
le futur ; compte au jour réel (rapports, comptabilité) ; numéro du jour de
saisie ; espèces dans la caisse du jour réel sauf si elle a été clôturée depuis.
"""
from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from catalogue.models import Produit, Variante
from comptes.models import Role, Utilisateur
from comptes.services import inscrire_boutique
from stock.models import Depot, MouvementStock
from stock.services import appliquer_mouvement
from tresorerie.models import ClotureCaisse, MouvementCaisse

from .models import Vente

MDP = "UnMotDePasseSolide123"


class VenteApresCoupureTests(APITestCase):
    def setUp(self):
        self.boutique, self.patron = inscrire_boutique({"nom": "Boutique Coupure"}, {"username": "patronK", "password": MDP})
        self.depot = Depot.objects.create(boutique=self.boutique, nom="Magasin")
        produit = Produit.objects.create(boutique=self.boutique, nom="Riz")
        self.variante = Variante.objects.create(produit=produit, prix_achat=600, prix_vente=1000)
        appliquer_mouvement(self.variante, self.depot, MouvementStock.Type.ENTREE, 50)
        self.client.force_authenticate(user=self.patron)
        self.il_y_a_deux_jours = timezone.now() - timedelta(days=2)

    def vendre(self, date_vente=None, quantite="2", montant="2000"):
        corps = {
            "depot": str(self.depot.id),
            "statut": "payee",
            "lignes_saisie": [{"variante": str(self.variante.id), "quantite": quantite}],
            "paiements_saisie": [{"mode": "especes", "montant": montant}],
        }
        if date_vente is not None:
            corps["date_vente"] = date_vente.isoformat()
        return self.client.post(reverse("vente-list"), corps, format="json")

    def test_vente_ordinaire_inchangee(self):
        reponse = self.vendre()
        self.assertEqual(reponse.status_code, status.HTTP_201_CREATED, reponse.data)
        vente = Vente.objects.get()
        self.assertFalse(vente.saisie_differee)
        self.assertLess(abs((vente.date_vente - vente.date_creation).total_seconds()), 5)

    def test_vente_saisie_apres_coupure_au_jour_reel(self):
        reponse = self.vendre(self.il_y_a_deux_jours)
        self.assertEqual(reponse.status_code, status.HTTP_201_CREATED, reponse.data)
        vente = Vente.objects.get()
        self.assertTrue(vente.saisie_differee)
        self.assertEqual(vente.date_vente, self.il_y_a_deux_jours)
        self.assertTrue(reponse.data["saisie_differee"])
        # Numéro du jour de saisie (pas de doublon possible avec les numéros de ce jour-là).
        self.assertIn(timezone.localdate().strftime("%Y%m%d"), vente.numero)
        # Le stock sort bien.
        self.assertEqual(vente.lignes.get().quantite, 2)

        # Rapports : comptée le jour réel, pas aujourd'hui.
        def nombre_ventes(jour):
            reponse = self.client.get(
                reverse("rapport-synthese-ventes"),
                {"date_debut": f"{jour.isoformat()}T00:00:00", "date_fin": f"{jour.isoformat()}T23:59:59"},
            )
            self.assertEqual(reponse.status_code, 200, reponse.data)
            return reponse.data[0]["nombre_ventes"]

        self.assertEqual(nombre_ventes(timezone.localtime(self.il_y_a_deux_jours).date()), 1)
        self.assertEqual(nombre_ventes(timezone.localdate()), 0)

    def test_especes_dans_la_caisse_du_jour_reel_si_pas_cloturee(self):
        self.vendre(self.il_y_a_deux_jours)
        mouvement = MouvementCaisse.objects.get(categorie=MouvementCaisse.Categorie.VENTE_ESPECES)
        self.assertEqual(mouvement.date_creation, self.il_y_a_deux_jours)
        self.assertIn("saisie après coupure", mouvement.motif)

    def test_especes_dans_la_caisse_du_jour_de_saisie_si_journee_cloturee(self):
        ClotureCaisse.objects.create(
            depot=self.depot, solde_theorique=0, solde_compte=0, utilisateur=self.patron,
        )
        self.vendre(self.il_y_a_deux_jours)
        mouvement = MouvementCaisse.objects.get(categorie=MouvementCaisse.Categorie.VENTE_ESPECES)
        self.assertLess(abs((timezone.now() - mouvement.date_creation).total_seconds()), 60)

    def test_ecriture_comptable_au_jour_reel(self):
        from comptabilite.models import EcritureComptable

        self.vendre(self.il_y_a_deux_jours)
        vente = Vente.objects.get()
        paiement = vente.paiements.get()
        ecriture = EcritureComptable.objects.filter(reference_type="ventes.Paiement", reference_id=paiement.id).first()
        self.assertIsNotNone(ecriture)
        self.assertEqual(ecriture.date_ecriture, self.il_y_a_deux_jours.date())

    def test_plus_de_7_jours_refuse(self):
        reponse = self.vendre(timezone.now() - timedelta(days=8))
        self.assertEqual(reponse.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Vente.objects.count(), 0)

    def test_date_future_refusee(self):
        reponse = self.vendre(timezone.now() + timedelta(hours=2))
        self.assertEqual(reponse.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Vente.objects.count(), 0)

    def test_caissier_sans_le_droit_refuse(self):
        caissier = Utilisateur(
            boutique=self.boutique, role=Role.objects.get(boutique=self.boutique, nom="Caissier"), username="caissierK",
        )
        caissier.set_password(MDP)
        caissier.save()
        self.client.force_authenticate(user=caissier)
        reponse = self.vendre(self.il_y_a_deux_jours)
        self.assertEqual(reponse.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("coupure", str(reponse.data))

        # Droit coché par le patron : accepté.
        role = caissier.role
        role.permissions = {**role.permissions, "saisir_vente_differee": True}
        role.save()
        caissier.refresh_from_db()
        reponse = self.vendre(self.il_y_a_deux_jours)
        self.assertEqual(reponse.status_code, status.HTTP_201_CREATED, reponse.data)

    def test_droit_par_defaut_des_roles(self):
        roles = {r.nom: r.permissions for r in Role.objects.filter(boutique=self.boutique)}
        self.assertTrue(roles["Patron"]["saisir_vente_differee"])
        self.assertFalse(roles["Gérant"]["saisir_vente_differee"])
        self.assertFalse(roles["Caissier"]["saisir_vente_differee"])

    def test_vente_poussee_par_un_appareil_garde_sa_date_reelle(self):
        import uuid

        self.boutique.synchro_autorisee = True
        self.boutique.option_en_ligne_offerte = True
        self.boutique.save(update_fields=["synchro_autorisee", "option_en_ligne_offerte"])
        vente_id = str(uuid.uuid4())
        reponse = self.client.post(
            reverse("sync-push"),
            {"changements": [{
                "table": "ventes.Vente", "action": "cree", "enregistrement_id": vente_id,
                "donnees": {
                    "depot": str(self.depot.id), "numero": "VTE-TEST-0001", "total_brut": "1000",
                    "remise": "0", "total_net": "1000", "statut": "payee",
                    "date_vente": self.il_y_a_deux_jours.isoformat(), "saisie_differee": True,
                    "date_creation": timezone.now().isoformat(), "date_modification": timezone.now().isoformat(),
                },
            }]},
            format="json",
        )
        self.assertEqual(reponse.data["resultats"][0]["statut"], "synchronise", reponse.data)
        vente = Vente.objects.get(id=vente_id)
        self.assertEqual(vente.date_vente, self.il_y_a_deux_jours)
        self.assertTrue(vente.saisie_differee)
