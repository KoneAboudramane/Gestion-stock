"""
Pays des boutiques et devise dans laquelle elles paient leur abonnement
(voir comptes.GrilleTarifaire et services.py::grille_tarifs).

`Boutique.devise` est autre chose : la devise AFFICHÉE dans l'appli (« FCFA »),
librement modifiable par le commerçant. Ici, c'est un code ISO 4217 (XOF,
XAF…), celui qu'attend un agrégateur de paiement.
"""

DEVISE_PAR_DEFAUT = "XOF"
PAYS_PAR_DEFAUT = "CI"

# Code ISO 3166 → (nom, devise ISO 4217). Ordre d'affichage : zone UEMOA,
# zone CEMAC, puis les autres.
PAYS = {
    "CI": ("Côte d'Ivoire", "XOF"),
    "SN": ("Sénégal", "XOF"),
    "ML": ("Mali", "XOF"),
    "BF": ("Burkina Faso", "XOF"),
    "NE": ("Niger", "XOF"),
    "TG": ("Togo", "XOF"),
    "BJ": ("Bénin", "XOF"),
    "GW": ("Guinée-Bissau", "XOF"),
    "CM": ("Cameroun", "XAF"),
    "GA": ("Gabon", "XAF"),
    "CG": ("Congo", "XAF"),
    "TD": ("Tchad", "XAF"),
    "CF": ("Centrafrique", "XAF"),
    "GQ": ("Guinée équatoriale", "XAF"),
    "GN": ("Guinée", "GNF"),
    "CD": ("RD Congo", "CDF"),
    "MR": ("Mauritanie", "MRU"),
    "GH": ("Ghana", "GHS"),
    "NG": ("Nigeria", "NGN"),
    "GM": ("Gambie", "GMD"),
    "SL": ("Sierra Leone", "SLE"),
    "LR": ("Liberia", "LRD"),
    "MA": ("Maroc", "MAD"),
    "FR": ("France", "EUR"),
}

CHOIX_PAYS = [(code, nom) for code, (nom, _devise) in PAYS.items()]

LIBELLES_DEVISES = {
    "XOF": "Franc CFA (Afrique de l'Ouest)",
    "XAF": "Franc CFA (Afrique centrale)",
    "GNF": "Franc guinéen",
    "CDF": "Franc congolais",
    "MRU": "Ouguiya",
    "GHS": "Cedi",
    "NGN": "Naira",
    "GMD": "Dalasi",
    "SLE": "Leone",
    "LRD": "Dollar libérien",
    "MAD": "Dirham",
    "EUR": "Euro",
}

CHOIX_DEVISES = [(code, f"{code} — {nom}") for code, nom in LIBELLES_DEVISES.items()]


def devise_du_pays(code_pays):
    """Devise d'abonnement d'un pays ; XOF si le pays est inconnu ou vide."""
    return PAYS.get(code_pays or "", (None, DEVISE_PAR_DEFAUT))[1]


def liste_pays():
    """Pour les écrans (formulaire d'inscription, site d'administration)."""
    return [{"code": code, "nom": nom, "devise": devise} for code, (nom, devise) in PAYS.items()]
