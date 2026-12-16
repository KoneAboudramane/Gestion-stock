import shutil
import tempfile
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse

from administration.tests_boutiques import MDP, BaseAdmin
from comptes.models import Utilisateur

from .models import VersionAppli
from .versions import cle_version, est_plus_recente

DOSSIER = tempfile.mkdtemp(prefix="versions-tests-")


@override_settings(TELECHARGEMENTS_DIR=Path(DOSSIER))
class VersionsApplisTests(BaseAdmin):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(DOSSIER, ignore_errors=True)

    def setUp(self):
        super().setUp()
        self.chef = Utilisateur.objects.create_superuser(username="chef", password=MDP, email="chef@x.com")

    def publier(self, **champs):
        corps = {
            "plateforme": "windows",
            "numero": "3.1.0",
            "nouveautes": "Paiement en ligne",
            "fichier": SimpleUploadedFile("Setup.exe", b"MZ-installateur", content_type="application/octet-stream"),
            **champs,
        }
        return self.client.post(reverse("admin-versions"), corps, format="multipart")

    def test_comparaison_des_numeros(self):
        self.assertEqual(cle_version("3.10.2"), (3, 10, 2))
        self.assertTrue(est_plus_recente("3.10.0", "3.9.9"))
        self.assertFalse(est_plus_recente("3.0.0", "3.0.0"))
        self.assertTrue(est_plus_recente("3.0.1", "3.0"))

    def test_reserve_au_superuser(self):
        self.connecter()
        self.assertEqual(self.client.get(reverse("admin-versions")).status_code, 403)
        self.assertEqual(self.publier().status_code, 403)

    def test_publier_signaler_et_telecharger(self):
        self.connecter(self.chef)
        r = self.publier()
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["dernieres"]["windows"]["numero"], "3.1.0")

        # Les applis demandent sans être connectées.
        self.client.credentials()
        r = self.client.get(reverse("versions-derniere"), {"plateforme": "windows", "version": "3.0.0"})
        self.assertTrue(r.json()["mise_a_jour_disponible"])
        self.assertEqual(r.json()["derniere"]["nouveautes"], "Paiement en ligne")
        r = self.client.get(reverse("versions-derniere"), {"plateforme": "windows", "version": "3.1.0"})
        self.assertFalse(r.json()["mise_a_jour_disponible"])
        r = self.client.get(reverse("versions-derniere"), {"plateforme": "android", "version": "3.0.0"})
        self.assertIsNone(r.json()["derniere"])
        self.assertFalse(r.json()["mise_a_jour_disponible"])

        r = self.client.get("/telecharger/windows/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(b"".join(r.streaming_content), b"MZ-installateur")
        self.assertIn("nafa-boutik-windows-3.1.0.exe", r["Content-Disposition"])
        self.assertEqual(self.client.get("/telecharger/mac/").status_code, 404)
        self.assertEqual(self.client.get("/telecharger/linux/").status_code, 404)

    def test_numero_doit_augmenter_et_fichier_obligatoire(self):
        self.connecter(self.chef)
        self.assertEqual(self.publier().status_code, 201)
        self.assertEqual(self.publier(numero="3.1.0").status_code, 400)
        self.assertEqual(self.publier(numero="3.0.9").status_code, 400)
        self.assertEqual(self.publier(numero="trois").status_code, 400)
        sans_fichier = {"plateforme": "android", "numero": "3.1.0"}
        self.assertEqual(self.client.post(reverse("admin-versions"), sans_fichier, format="multipart").status_code, 400)

    def test_fichier_depose_a_la_main(self):
        (Path(DOSSIER) / "nafa-3.2.0.apk").write_bytes(b"APK")
        self.connecter(self.chef)
        r = self.client.post(
            reverse("admin-versions"),
            {"plateforme": "android", "numero": "3.2.0", "nom_fichier_depose": "nafa-3.2.0.apk"},
            format="multipart",
        )
        self.assertEqual(r.status_code, 201, r.data)
        r = self.client.get("/telecharger/android/")
        self.assertEqual(b"".join(r.streaming_content), b"APK")
        r = self.client.post(
            reverse("admin-versions"),
            {"plateforme": "android", "numero": "3.3.0", "nom_fichier_depose": "../../secret.txt"},
            format="multipart",
        )
        self.assertEqual(r.status_code, 400)

    def test_retirer_une_version(self):
        self.connecter(self.chef)
        self.publier()
        self.publier(numero="3.2.0", fichier=SimpleUploadedFile("b.exe", b"B"))
        version = VersionAppli.objects.get(numero="3.2.0")
        r = self.client.delete(f"{reverse('admin-versions')}?id={version.id}")
        self.assertEqual(r.data["dernieres"]["windows"]["numero"], "3.1.0")
