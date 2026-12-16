"""
Prestataires de paiement en ligne de l'abonnement (paiements.PaiementEnLigne).

Interface commune : `creer` donne l'adresse de la page de paiement, `verifier`
demande au prestataire l'état réel d'une transaction. On ne croit jamais
l'appli ni la notification seule : seul `verifier` décide qu'un paiement est
réussi.

- `Simulateur` : page de paiement factice servie par notre serveur, disponible
  seulement en développement (settings.DEBUG). Sert à tester tout le parcours
  sans compte marchand.
- `CinetPay` : prêt, inactif tant que CINETPAY_APIKEY et CINETPAY_SITE_ID ne
  sont pas dans l'environnement. API v2 (https://docs.cinetpay.com) : à
  revérifier sur la documentation au moment de l'ouverture du compte marchand.

Ajouter un prestataire : une classe de plus ici et une entrée dans PRESTATAIRES.
"""
import json
import logging
import urllib.error
import urllib.request

from django.conf import settings

journal = logging.getLogger(__name__)

REUSSI = "reussi"
ECHOUE = "echoue"
EN_ATTENTE = "en_attente"


class ErreurPrestataire(Exception):
    """Le prestataire n'a pas répondu ou a refusé la demande (message pour le commerçant)."""


class Prestataire:
    code = ""
    libelle = ""

    def est_configure(self):
        raise NotImplementedError

    def creer(self, paiement, url_retour, url_notification):
        """Retourne (url_paiement, reference_prestataire, donnees_brutes)."""
        raise NotImplementedError

    def verifier(self, paiement):
        """Retourne (statut, reference_prestataire, message, donnees_brutes)."""
        raise NotImplementedError


class Simulateur(Prestataire):
    code = "simulateur"
    libelle = "Simulateur (développement)"

    def est_configure(self):
        return bool(settings.DEBUG)

    def creer(self, paiement, url_retour, url_notification):
        url = f"{url_notification.rsplit('/notification/', 1)[0]}/simulateur/{paiement.reference}/"
        return url, f"SIM-{paiement.reference}", {"simulation": EN_ATTENTE, "url_retour": url_retour}

    def verifier(self, paiement):
        etat = (paiement.donnees_brutes or {}).get("simulation", EN_ATTENTE)
        message = {REUSSI: "Paiement simulé accepté.", ECHOUE: "Paiement simulé refusé."}.get(etat, "")
        return etat, paiement.reference_prestataire, message, paiement.donnees_brutes or {}


class CinetPay(Prestataire):
    code = "cinetpay"
    libelle = "CinetPay"
    URL_PAIEMENT = "https://api-checkout.cinetpay.com/v2/payment"
    URL_VERIFICATION = "https://api-checkout.cinetpay.com/v2/payment/check"

    def _cles(self):
        return getattr(settings, "CINETPAY_APIKEY", ""), getattr(settings, "CINETPAY_SITE_ID", "")

    def est_configure(self):
        cle, site = self._cles()
        return bool(cle and site)

    def _poster(self, url, corps):
        requete = urllib.request.Request(
            url, data=json.dumps(corps).encode(), headers={"Content-Type": "application/json"}, method="POST"
        )
        try:
            with urllib.request.urlopen(requete, timeout=20) as reponse:
                return json.loads(reponse.read().decode() or "{}")
        except urllib.error.HTTPError as erreur:
            try:
                return json.loads(erreur.read().decode() or "{}")
            except ValueError:
                raise ErreurPrestataire("Le service de paiement a refusé la demande.") from erreur
        except (urllib.error.URLError, TimeoutError, ValueError) as erreur:
            journal.warning("CinetPay injoignable : %s", erreur)
            raise ErreurPrestataire("Le service de paiement ne répond pas. Réessayez dans un moment.") from erreur

    def creer(self, paiement, url_retour, url_notification):
        cle, site = self._cles()
        boutique = paiement.boutique
        payeur = paiement.demandeur
        # Pré-remplissage de la page CinetPay (modifiable là-bas). La carte se saisit chez eux, jamais ici.
        client = {
            "customer_name": (payeur.last_name if payeur else "") or boutique.nom[:50],
            "customer_surname": (payeur.first_name if payeur else "") or boutique.nom[:50],
            "customer_email": (payeur.email if payeur else "") or boutique.email,
            "customer_phone_number": paiement.numero_payeur or (payeur.telephone if payeur else ""),
            "customer_country": boutique.pays,
        }
        reponse = self._poster(self.URL_PAIEMENT, {
            **{cle_client: valeur for cle_client, valeur in client.items() if valeur},
            "apikey": cle,
            "site_id": site,
            "transaction_id": paiement.reference,
            "amount": int(paiement.montant),
            "currency": paiement.devise,
            "description": f"Abonnement Nafa Boutik - {boutique.nom}"[:100],
            "notify_url": url_notification,
            "return_url": url_retour,
            # Le moyen choisi dans l'appli : Mobile Money seul ou carte seule.
            "channels": {"mobile_money": "MOBILE_MONEY", "carte": "CREDIT_CARD"}.get(paiement.moyen, "ALL"),
            "lang": "fr",
            "metadata": str(boutique.id),
        })
        url = (reponse.get("data") or {}).get("payment_url")
        if str(reponse.get("code")) != "201" or not url:
            journal.warning("CinetPay a refusé la création : %s", reponse)
            raise ErreurPrestataire(reponse.get("description") or reponse.get("message") or "Paiement refusé par le service.")
        return url, (reponse.get("data") or {}).get("payment_token", ""), {"creation": reponse}

    def verifier(self, paiement):
        cle, site = self._cles()
        reponse = self._poster(self.URL_VERIFICATION, {
            "apikey": cle, "site_id": site, "transaction_id": paiement.reference,
        })
        donnees = reponse.get("data") or {}
        etat = str(donnees.get("status") or "").upper()
        statut = REUSSI if etat == "ACCEPTED" else ECHOUE if etat in {"REFUSED", "CANCELED", "CANCELLED"} else EN_ATTENTE
        # Contrôle de cohérence : montant et devise doivent être ceux que nous avons fixés.
        if statut == REUSSI and (
            str(donnees.get("currency") or paiement.devise) != paiement.devise
            or int(float(donnees.get("amount") or 0)) != int(paiement.montant)
        ):
            journal.error("CinetPay : montant ou devise différents pour %s : %s", paiement.reference, donnees)
            statut, etat = EN_ATTENTE, "MONTANT_DIFFERENT"
        reference = str(donnees.get("operator_id") or donnees.get("payment_method") or paiement.reference_prestataire)
        return statut, reference, reponse.get("message") or etat, {**(paiement.donnees_brutes or {}), "verification": reponse}


PRESTATAIRES = {p.code: p for p in (CinetPay(), Simulateur())}


def prestataire_actif():
    """
    Le prestataire à utiliser maintenant, ou None (bouton caché) : CinetPay si
    l'administrateur a allumé le paiement en ligne et que les clés sont là ;
    sinon le simulateur, en développement seulement.
    """
    from comptes.models import ReglagesPlateforme

    reel = PRESTATAIRES["cinetpay"]
    if ReglagesPlateforme.obtenir().paiement_en_ligne_actif and reel.est_configure():
        return reel
    simulateur = PRESTATAIRES["simulateur"]
    return simulateur if simulateur.est_configure() else None
