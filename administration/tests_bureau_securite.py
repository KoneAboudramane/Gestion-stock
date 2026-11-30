"""
Espace Admin du bureau / web / mobile : double vérification (code demandé une
fois à l'ouverture, jeton joint ensuite à chaque action) et essais de mot de
passe en série freinés (core/anti_essais.py), y compris pour la connexion des
commerçants.
"""
from django.core.cache import cache
from django.urls import reverse
from rest_framework.test import APITestCase

from comptes.models import Utilisateur

from . import totp
from .models import ProfilAdmin

MDP = "UnMotDePasseSolide123"


def code_actuel(secret, decalage=0):
    return totp._code_pour_pas(secret, totp.pas_actuel() + decalage)


class DoubleVerificationBureauTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = Utilisateur.objects.create_user(username="admin2fa", password=MDP, is_staff=True)
        self.secret = totp.generer_secret()
        ProfilAdmin.objects.create(
            utilisateur=self.admin, droits={"comptes": True},
            double_verification_exigee=True, totp_secret=self.secret, totp_actif=True,
        )
        self.identifiants = {"username": "admin2fa", "password": MDP}

    def verifier_acces(self, **entetes):
        return self.client.post(reverse("verifier-acces-admin"), self.identifiants, format="json", **entetes)

    def lister_comptes(self, **entetes):
        return self.client.post(reverse("lister-comptes"), self.identifiants, format="json", **entetes)

    def obtenir_jeton(self):
        etape = self.verifier_acces().data
        reponse = self.client.post(
            reverse("verifier-acces-admin-code"),
            {"jeton_etape": etape["jeton_etape"], "code": code_actuel(self.secret)},
            format="json",
        )
        self.assertEqual(reponse.status_code, 200, reponse.data)
        return reponse.data["jeton_admin"]

    def test_mot_de_passe_seul_ne_suffit_plus(self):
        reponse = self.verifier_acces()
        self.assertFalse(reponse.data["autorise"])
        self.assertTrue(reponse.data["code_requis"])
        self.assertTrue(reponse.data["jeton_etape"])

    def test_action_refusee_sans_jeton_meme_avec_le_bon_mot_de_passe(self):
        reponse = self.lister_comptes()
        self.assertEqual(reponse.status_code, 403)
        self.assertTrue(reponse.data["code_requis"])

    def test_code_juste_ouvre_l_espace_et_les_actions(self):
        jeton = self.obtenir_jeton()
        self.assertTrue(self.verifier_acces(HTTP_X_JETON_ADMIN=jeton).data["autorise"])
        self.assertEqual(self.lister_comptes(HTTP_X_JETON_ADMIN=jeton).status_code, 200)

    def test_code_faux_refuse(self):
        etape = self.verifier_acces().data
        reponse = self.client.post(
            reverse("verifier-acces-admin-code"),
            {"jeton_etape": etape["jeton_etape"], "code": "000000"},
            format="json",
        )
        self.assertEqual(reponse.status_code, 401)
        self.assertNotIn("jeton_admin", reponse.data)

    def test_jeton_d_un_autre_admin_refuse(self):
        jeton = self.obtenir_jeton()
        autre = Utilisateur.objects.create_user(username="autre2fa", password=MDP, is_staff=True)
        ProfilAdmin.objects.create(
            utilisateur=autre, droits={"comptes": True},
            double_verification_exigee=True, totp_secret=totp.generer_secret(), totp_actif=True,
        )
        reponse = self.client.post(
            reverse("lister-comptes"), {"username": "autre2fa", "password": MDP},
            format="json", HTTP_X_JETON_ADMIN=jeton,
        )
        self.assertEqual(reponse.status_code, 403)

    def test_changer_de_mot_de_passe_annule_le_jeton(self):
        jeton = self.obtenir_jeton()
        self.admin.set_password("UnAutreMotDePasse456")
        self.admin.save()
        self.identifiants["password"] = "UnAutreMotDePasse456"
        self.assertEqual(self.lister_comptes(HTTP_X_JETON_ADMIN=jeton).status_code, 403)

    def test_jeton_falsifie_refuse(self):
        self.assertEqual(self.lister_comptes(HTTP_X_JETON_ADMIN="faux:jeton").status_code, 403)

    def test_le_jeton_ne_remplace_pas_le_mot_de_passe(self):
        jeton = self.obtenir_jeton()
        self.identifiants["password"] = "mauvais"
        self.assertEqual(self.lister_comptes(HTTP_X_JETON_ADMIN=jeton).status_code, 403)

    def test_laissez_passer_du_bureau_exige_aussi_le_code(self):
        ProfilAdmin.objects.filter(utilisateur=self.admin).update(droits={"laissez_passer": True})
        reponse = self.client.post(
            reverse("admin-laissez-passer-appli"), {**self.identifiants, "action": "lister"}, format="json"
        )
        self.assertEqual(reponse.status_code, 403)
        self.assertTrue(reponse.data["code_requis"])

    def test_appli_pas_encore_configuree(self):
        ProfilAdmin.objects.filter(utilisateur=self.admin).update(totp_actif=False, totp_secret="")
        reponse = self.verifier_acces()
        self.assertFalse(reponse.data["autorise"])
        self.assertTrue(reponse.data["configuration_requise"])

    def test_sans_double_verification_rien_ne_change(self):
        ProfilAdmin.objects.filter(utilisateur=self.admin).update(double_verification_exigee=False)
        self.assertTrue(self.verifier_acces().data["autorise"])
        self.assertEqual(self.lister_comptes().status_code, 200)


class EssaisEnSerieTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = Utilisateur.objects.create_user(username="adminessais", password=MDP, is_staff=True)
        self.patron = Utilisateur.objects.create_user(username="patronessais", password=MDP)

    def test_admin_bloque_apres_dix_mots_de_passe_faux(self):
        for _ in range(10):
            reponse = self.client.post(
                reverse("verifier-acces-admin"), {"username": "adminessais", "password": "faux"}, format="json"
            )
            self.assertFalse(reponse.data["autorise"])
        # Même le bon mot de passe attend la fin du blocage.
        reponse = self.client.post(
            reverse("verifier-acces-admin"), {"username": "adminessais", "password": MDP}, format="json"
        )
        self.assertEqual(reponse.status_code, 429)
        self.assertIn("Trop d'essais", reponse.data["detail"])

    def test_actions_admin_reussies_jamais_bloquees(self):
        for _ in range(25):
            reponse = self.client.post(
                reverse("lister-comptes"), {"username": "adminessais", "password": MDP}, format="json"
            )
            self.assertEqual(reponse.status_code, 200)

    def test_une_reussite_remet_le_compteur_a_zero(self):
        for _ in range(9):
            self.client.post(reverse("lister-comptes"), {"username": "adminessais", "password": "faux"}, format="json")
        self.client.post(reverse("lister-comptes"), {"username": "adminessais", "password": MDP}, format="json")
        for _ in range(9):
            self.client.post(reverse("lister-comptes"), {"username": "adminessais", "password": "faux"}, format="json")
        reponse = self.client.post(reverse("lister-comptes"), {"username": "adminessais", "password": MDP}, format="json")
        self.assertEqual(reponse.status_code, 200)

    def test_connexion_commercant_bloquee_apres_dix_echecs(self):
        for _ in range(10):
            reponse = self.client.post(
                reverse("connexion"), {"username": "patronessais", "password": "faux"}, format="json"
            )
            self.assertEqual(reponse.status_code, 401)
        reponse = self.client.post(reverse("connexion"), {"username": "patronessais", "password": MDP}, format="json")
        self.assertEqual(reponse.status_code, 429)

    def test_blocage_d_un_compte_ne_gene_pas_les_autres(self):
        autre = Utilisateur.objects.create_user(username="vendeuse", password=MDP)
        for _ in range(10):
            self.client.post(reverse("connexion"), {"username": "patronessais", "password": "faux"}, format="json")
        reponse = self.client.post(reverse("connexion"), {"username": autre.username, "password": MDP}, format="json")
        self.assertEqual(reponse.status_code, 200)

    def test_adresse_bloquee_apres_trente_echecs_sur_des_comptes_differents(self):
        for i in range(30):
            self.client.post(reverse("connexion"), {"username": f"inconnu{i}", "password": "faux"}, format="json")
        reponse = self.client.post(reverse("connexion"), {"username": "patronessais", "password": MDP}, format="json")
        self.assertEqual(reponse.status_code, 429)
