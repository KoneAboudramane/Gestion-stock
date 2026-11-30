"""
Freins aux essais de mots de passe en boucle (connexion des commerçants,
actions de l'Espace Admin du bureau).

Seuls les ÉCHECS sont comptés : un utilisateur qui se trompe une ou deux fois,
ou un admin qui enchaîne les actions (chacune revérifie son mot de passe),
n'est jamais gêné. Deux compteurs sur une fenêtre de 15 minutes :
- par identifiant visé : protège un compte précis, d'où que viennent les essais ;
- par adresse : freine celui qui essaie beaucoup d'identifiants différents.
  Seuil plus large, car plusieurs boutiques peuvent partager une même adresse
  (réseaux mobiles).
Une réussite efface le compteur de l'identifiant (pas celui de l'adresse).
"""
from django.contrib.auth import authenticate
from django.core.cache import cache
from rest_framework.exceptions import Throttled
from rest_framework.throttling import BaseThrottle

FENETRE = 15 * 60
MAX_PAR_IDENTIFIANT = 10
MAX_PAR_ADRESSE = 30


class TropDEssais(Throttled):
    default_detail = "Trop d'essais de mot de passe."

    def __init__(self, attente):
        minutes = max(1, round(attente / 60))
        super().__init__(
            wait=attente,
            detail=f"Trop d'essais de mot de passe : réessayez dans {minutes} min.",
        )


def _adresse(request):
    # Même identification de l'appelant que les autres limites DRF du projet.
    return BaseThrottle().get_ident(request)


def _cles(categorie, request, identifiant):
    identifiant = str(identifiant or "").strip().lower()
    return (
        f"essais:{categorie}:id:{identifiant}",
        f"essais:{categorie}:ip:{_adresse(request)}",
    )


def verifier_pas_bloque(categorie, request, identifiant):
    """Lève TropDEssais (réponse 429) si l'identifiant ou l'adresse a trop échoué."""
    cle_id, cle_ip = _cles(categorie, request, identifiant)
    if cache.get(cle_id, 0) >= MAX_PAR_IDENTIFIANT or cache.get(cle_ip, 0) >= MAX_PAR_ADRESSE:
        raise TropDEssais(FENETRE)


def noter_echec(categorie, request, identifiant):
    for cle in _cles(categorie, request, identifiant):
        # add() ne fait rien si la clé existe : la fenêtre part du premier échec.
        cache.add(cle, 0, FENETRE)
        try:
            cache.incr(cle)
        except ValueError:  # clé expirée entre add() et incr()
            cache.set(cle, 1, FENETRE)


def effacer_echecs(categorie, request, identifiant):
    cache.delete(_cles(categorie, request, identifiant)[0])


def authentifier_admin(request, username, password):
    """
    authenticate() pour les actions admin du bureau, freiné : renvoie le compte
    s'il s'agit d'un administrateur actif, sinon None (échec compté).
    """
    username = str(username or "")
    verifier_pas_bloque("admin", request, username)
    utilisateur = authenticate(request, username=username, password=str(password or ""))
    if not (utilisateur and utilisateur.is_active and (utilisateur.is_staff or utilisateur.is_superuser)):
        noter_echec("admin", request, username)
        return None
    effacer_echecs("admin", request, username)
    return utilisateur
