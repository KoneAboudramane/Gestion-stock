import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

import { executer, unResultat } from "../../electron/db/helpers";
import { syntheseVentes, ventesParJour } from "../../electron/services/rapports";
import { ErreurVente, creerVente, listerVentes, obtenirVente } from "../../electron/services/ventes";
import { creerBaseDeTest } from "../setup";

// Vente faite pendant une coupure de courant, saisie après coup (miroir de
// ventes/tests_apres_coupure.py) : jour réel dans les rapports, numéro du jour
// de saisie, espèces dans la caisse du jour réel sauf journée déjà clôturée.

const JOUR_MS = 24 * 3600_000;

describe("vente saisie après une coupure de courant", () => {
  const boutiqueId = randomUUID();
  const depotId = randomUUID();
  let varianteId: string;

  beforeEach(async () => {
    await creerBaseDeTest();
    const produitId = randomUUID();
    varianteId = randomUUID();
    executer("INSERT INTO produits (id, boutique_id, nom) VALUES (?, ?, ?)", [produitId, boutiqueId, "Riz"]);
    executer("INSERT INTO variantes (id, produit_id, prix_achat, prix_vente, seuil_alerte) VALUES (?, ?, ?, ?, ?)", [
      varianteId,
      produitId,
      600,
      1000,
      5,
    ]);
    executer("INSERT INTO depots (id, boutique_id, nom) VALUES (?, ?, ?)", [depotId, boutiqueId, "Magasin"]);
    executer("INSERT INTO stocks (id, variante_id, depot_id, quantite) VALUES (?, ?, ?, ?)", [
      randomUUID(),
      varianteId,
      depotId,
      50,
    ]);
  });

  function vendre(dateVente?: string) {
    return creerVente({
      boutiqueId,
      depotId,
      utilisateurId: "1",
      statut: "payee",
      lignes: [{ varianteId, quantite: 2 }],
      paiements: [{ mode: "especes", montant: 2000 }],
      dateVente,
    });
  }

  function jourIso(ms: number): string {
    return new Date(ms).toISOString().slice(0, 10);
  }

  it("vente ordinaire : date réelle = heure de saisie, pas de marque", () => {
    const { id } = vendre();
    const vente = unResultat<{ date_vente: string; date_creation: string; saisie_differee: number }>(
      "SELECT date_vente, date_creation, saisie_differee FROM ventes WHERE id = ?",
      [id],
    );
    expect(vente!.date_vente).toBe(vente!.date_creation);
    expect(Number(vente!.saisie_differee)).toBe(0);
  });

  it("comptée au jour réel dans les rapports, numéro du jour de saisie, marquée dans l'historique", () => {
    const ilYaDeuxJours = new Date(Date.now() - 2 * JOUR_MS).toISOString();
    const { id, numero } = vendre(ilYaDeuxJours);

    const aujourdHui = new Date();
    const prefixe = `VTE-${aujourdHui.getFullYear()}${String(aujourdHui.getMonth() + 1).padStart(2, "0")}${String(aujourdHui.getDate()).padStart(2, "0")}`;
    expect(numero.startsWith(prefixe)).toBe(true);

    const jourReel = jourIso(Date.parse(ilYaDeuxJours));
    const auj = jourIso(Date.now());
    expect(syntheseVentes(boutiqueId, `${jourReel}T00:00:00.000Z`, `${jourReel}T23:59:59.999Z`).nombreVentes).toBe(1);
    expect(syntheseVentes(boutiqueId, `${auj}T00:00:00.000Z`, `${auj}T23:59:59.999Z`).nombreVentes).toBe(0);
    expect(ventesParJour(boutiqueId, `${jourReel}T00:00:00.000Z`, `${auj}T23:59:59.999Z`)).toEqual([
      { jour: jourReel, totalNet: 2000 },
    ]);

    const resume = listerVentes(boutiqueId).find((v) => v.id === id)!;
    expect(resume.dateCreation).toBe(ilYaDeuxJours);
    expect(Number(resume.saisieDifferee)).toBe(1);
    expect(resume.dateSaisie).not.toBe(ilYaDeuxJours);
    expect(Number(obtenirVente(id)!.saisieDifferee)).toBe(1);
  });

  it("espèces dans la caisse du jour réel, ou du jour de saisie si la journée a été clôturée depuis", () => {
    const ilYaDeuxJours = new Date(Date.now() - 2 * JOUR_MS).toISOString();
    vendre(ilYaDeuxJours);
    const premier = unResultat<{ date_creation: string; motif: string }>(
      "SELECT date_creation, motif FROM mouvements_caisse ORDER BY date_creation LIMIT 1",
    );
    expect(premier!.date_creation).toBe(ilYaDeuxJours);
    expect(premier!.motif).toContain("saisie après coupure");

    // Clôture faite hier : une autre vente d'il y a deux jours ne rouvre pas cette journée.
    executer(
      "INSERT INTO clotures_caisse (id, depot_id, solde_theorique, solde_compte, ecart, date_creation, date_modification) VALUES (?, ?, 0, 0, 0, ?, ?)",
      [randomUUID(), depotId, new Date(Date.now() - JOUR_MS).toISOString(), new Date(Date.now() - JOUR_MS).toISOString()],
    );
    const { numero } = vendre(ilYaDeuxJours);
    const second = unResultat<{ date_creation: string }>("SELECT date_creation FROM mouvements_caisse WHERE motif LIKE ?", [
      `Vente ${numero}%`,
    ]);
    expect(Date.now() - Date.parse(second!.date_creation)).toBeLessThan(60_000);
  });

  it("refuse plus de 7 jours en arrière ou une date future, sans rien écrire", () => {
    expect(() => vendre(new Date(Date.now() - 8 * JOUR_MS).toISOString())).toThrow(ErreurVente);
    expect(() => vendre(new Date(Date.now() + 2 * 3600_000).toISOString())).toThrow(/futur/);
    expect(unResultat<{ n: number }>("SELECT COUNT(*) as n FROM ventes")!.n).toBe(0);
  });
});
