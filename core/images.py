"""
Photos d'articles (catalogue.Produit / Variante : `vignette`, `photo_grande`) :
data URL d'une image déjà réduite et compressée par l'appareil. Ce contrôle est
commun à l'API et à la synchronisation : tout autre contenu, ou trop lourd, est
refusé (vidé à la synchro).
"""

LIMITES_IMAGES = {"vignette": 30_000, "photo_grande": 300_000}
PREFIXES_IMAGES = ("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")


def image_acceptable(champ, valeur):
    if champ not in LIMITES_IMAGES or valeur in (None, ""):
        return True
    return isinstance(valeur, str) and valeur.startswith(PREFIXES_IMAGES) and len(valeur) <= LIMITES_IMAGES[champ]
