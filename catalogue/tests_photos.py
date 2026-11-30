"""
Photos d'articles (Produit / Variante : vignette, photo_grande) : petite image
déjà compressée par l'appareil, en texte. Acceptée seulement si c'est bien une
image JPEG/PNG/WebP sous la limite — par l'API comme par la synchronisation.
"""
import uuid

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from comptes.services import inscrire_boutique

from .models import Produit, Variante

MDP = "UnMotDePasseSolide123"
VIGNETTE = "data:image/jpeg;base64," + "A" * 2000
GRANDE = "data:image/jpeg;base64," + "B" * 20000


class PhotosArticlesTests(APITestCase):
    def setUp(self):
        self.boutique, self.patron = inscrire_boutique({"nom": "Boutique Photo"}, {"username": "patronP", "password": MDP})
        self.boutique.synchro_autorisee = True
        self.boutique.option_en_ligne_offerte = True
        self.boutique.save(update_fields=["synchro_autorisee", "option_en_ligne_offerte"])
        self.produit = Produit.objects.create(boutique=self.boutique, nom="Pagne")
        self.variante = Variante.objects.create(produit=self.produit, prix_vente=5000)
        self.client.force_authenticate(user=self.patron)

    def pousser(self, table, objet, donnees):
        maintenant = timezone.now().isoformat()
        return self.client.post(
            reverse("sync-push"),
            {"changements": [{
                "table": table, "action": "modifie", "enregistrement_id": str(objet.id),
                "donnees": {**donnees, "date_modification": maintenant},
            }]},
            format="json",
        )

    def test_api_accepte_une_photo_compressee(self):
        reponse = self.client.patch(
            reverse("produit-detail", args=[self.produit.id]),
            {"vignette": VIGNETTE, "photo_grande": GRANDE},
            format="json",
        )
        self.assertEqual(reponse.status_code, 200, reponse.data)
        self.produit.refresh_from_db()
        self.assertEqual(self.produit.vignette, VIGNETTE)
        self.assertEqual(self.produit.photo_grande, GRANDE)

    def test_api_refuse_autre_chose_qu_une_image(self):
        for valeur in ("<script>alert(1)</script>", "data:image/svg+xml;base64,AAAA", "data:image/jpeg;base64," + "A" * 40_000):
            reponse = self.client.patch(
                reverse("produit-detail", args=[self.produit.id]), {"vignette": valeur}, format="json"
            )
            self.assertEqual(reponse.status_code, 400, valeur[:30])
        self.produit.refresh_from_db()
        self.assertEqual(self.produit.vignette, "")

    def test_synchro_transporte_la_photo_de_l_article_et_de_la_variante(self):
        self.assertEqual(self.pousser("catalogue.Produit", self.produit, {"vignette": VIGNETTE, "photo_grande": GRANDE})
                         .data["resultats"][0]["statut"], "synchronise")
        self.assertEqual(self.pousser("catalogue.Variante", self.variante, {"vignette": VIGNETTE})
                         .data["resultats"][0]["statut"], "synchronise")
        self.produit.refresh_from_db()
        self.variante.refresh_from_db()
        self.assertEqual(self.produit.photo_grande, GRANDE)
        self.assertEqual(self.variante.vignette, VIGNETTE)

        # Et repart vers les autres appareils.
        pull = self.client.get(reverse("sync-pull"))
        produits = next(t for t in pull.data["tables"] if t["table"] == "catalogue.Produit")["enregistrements"]
        self.assertEqual(next(p for p in produits if p["id"] == str(self.produit.id))["vignette"], VIGNETTE)

    def test_synchro_vide_une_photo_suspecte_sans_bloquer_le_reste(self):
        reponse = self.pousser("catalogue.Produit", self.produit, {"nom": "Pagne wax", "vignette": "<svg onload=x>"})
        self.assertEqual(reponse.data["resultats"][0]["statut"], "synchronise")
        self.produit.refresh_from_db()
        self.assertEqual(self.produit.nom, "Pagne wax")
        self.assertEqual(self.produit.vignette, "")

    def test_creation_sans_photo_inchangee(self):
        reponse = self.pousser(
            "catalogue.Produit",
            Produit(id=uuid.uuid4(), boutique=self.boutique, nom="x"),
            {"nom": "Nouveau sans photo"},
        )
        self.assertEqual(reponse.data["resultats"][0]["statut"], "synchronise")
