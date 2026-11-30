import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

import { executer, unResultat } from "../../electron/db/helpers";
import { listerVariantesCatalogue } from "../../electron/services/catalogue";
import {
  ErreurProduit,
  creerProduit,
  creerVariante,
  definirPhotoProduit,
  definirPhotoVariante,
  listerProduits,
  obtenirProduit,
} from "../../electron/services/produits";
import { creerBaseDeTest } from "../setup";

// Photos d'articles (miroir de catalogue/tests_photos.py) : la variante montre
// sa photo, sinon celle de l'article ; seules de petites images sont acceptées.

const photo = (lettre: string) => ({
  vignette: `data:image/jpeg;base64,${lettre.repeat(1500)}`,
  photoGrande: `data:image/jpeg;base64,${lettre.repeat(15000)}`,
});

describe("photos d'articles", () => {
  const boutiqueId = randomUUID();
  const depotId = randomUUID();

  beforeEach(async () => {
    await creerBaseDeTest();
    executer("INSERT INTO depots (id, boutique_id, nom) VALUES (?, ?, ?)", [depotId, boutiqueId, "Magasin"]);
  });

  function stocker(varianteId: string) {
    executer("INSERT INTO stocks (id, variante_id, depot_id, quantite) VALUES (?, ?, ?, ?)", [randomUUID(), varianteId, depotId, 5]);
  }

  it("photo de l'article : fiche, liste, caisse ; marquée à synchroniser ; retirable", () => {
    const { produitId, varianteId } = creerProduit({ boutiqueId, nom: "Pagne", prixVente: 5000 });
    stocker(varianteId);
    executer("UPDATE produits SET synchronise = 1 WHERE id = ?", [produitId]);

    definirPhotoProduit(produitId, photo("A"));
    const fiche = obtenirProduit(produitId)!;
    expect(fiche.photoGrande).toBe(photo("A").photoGrande);
    expect(listerProduits(boutiqueId)[0].vignette).toBe(photo("A").vignette);
    expect(listerVariantesCatalogue(boutiqueId, depotId)[0].vignette).toBe(photo("A").vignette);
    expect(Number(unResultat<{ s: number }>("SELECT synchronise as s FROM produits WHERE id = ?", [produitId])!.s)).toBe(0);

    definirPhotoProduit(produitId, null);
    expect(obtenirProduit(produitId)!.photoGrande).toBe("");
    expect(listerProduits(boutiqueId)[0].vignette).toBe("");
  });

  it("la variante montre sa photo, sinon celle de l'article", () => {
    const { produitId, varianteId: rouge } = creerProduit({ boutiqueId, nom: "T-shirt", prixVente: 3000 });
    const bleu = creerVariante({ produitId, prixVente: 3000 });
    stocker(rouge);
    stocker(bleu);
    definirPhotoProduit(produitId, photo("A"));
    definirPhotoVariante(bleu, photo("B"));

    const catalogue = new Map(listerVariantesCatalogue(boutiqueId, depotId).map((v) => [v.id, v.vignette]));
    expect(catalogue.get(rouge)).toBe(photo("A").vignette);
    expect(catalogue.get(bleu)).toBe(photo("B").vignette);
    const variantes = new Map(obtenirProduit(produitId)!.variantes.map((v) => [v.id, v.vignette]));
    expect(variantes.get(rouge)).toBe("");
    expect(variantes.get(bleu)).toBe(photo("B").vignette);
  });

  it("liste : sans photo d'article, la première variante qui en a une", () => {
    const { produitId } = creerProduit({ boutiqueId, nom: "Chaussure", prixVente: 9000 });
    const v2 = creerVariante({ produitId, prixVente: 9000 });
    definirPhotoVariante(v2, photo("C"));
    expect(listerProduits(boutiqueId)[0].vignette).toBe(photo("C").vignette);
  });

  it("refuse ce qui n'est pas une petite image", () => {
    const { produitId } = creerProduit({ boutiqueId, nom: "Savon", prixVente: 500 });
    expect(() => definirPhotoProduit(produitId, { vignette: "<svg onload=x>", photoGrande: photo("A").photoGrande })).toThrow(ErreurProduit);
    expect(() =>
      definirPhotoProduit(produitId, { vignette: `data:image/jpeg;base64,${"A".repeat(40_000)}`, photoGrande: photo("A").photoGrande }),
    ).toThrow(/trop lourde/);
    expect(obtenirProduit(produitId)!.photoGrande).toBe("");
  });
});
