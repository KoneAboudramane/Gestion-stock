import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { executer, unResultat } from "../../electron/db/helpers";
import {
  etatReinitialisation,
  reinitialiserLocalement,
  ReinitialisationInterditeError,
} from "../../electron/services/reinitialisation";
import { synchroniser } from "../../electron/services/sync";
import type { Session } from "../../electron/services/auth";
import { creerBaseDeTest } from "../setup";

const B = "b1";
const SESSION = { accessToken: "jeton", boutiqueId: B, synchroAutorisee: true, role: "Patron" } as Session;

function compter(table: string, where = "1 = 1", parametres: string[] = []): number {
  return Number(unResultat<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`, parametres)?.n ?? 0);
}

function remplirBoutique(): void {
  executer("INSERT INTO boutiques (id, nom, synchronise) VALUES (?, 'Boutique', 1)", [B]);
  executer(
    "INSERT INTO depots (id, boutique_id, nom, date_creation, synchronise) VALUES ('d1', ?, 'Magasin', '2026-01-01', 1)",
    [B],
  );
  executer(
    "INSERT INTO depots (id, boutique_id, nom, date_creation, synchronise) VALUES ('d2', ?, 'Entrepôt', '2026-02-01', 1)",
    [B],
  );
  executer("INSERT INTO produits (id, boutique_id, nom, synchronise) VALUES ('p1', ?, 'Riz', 1)", [B]);
  executer("INSERT INTO variantes (id, produit_id, prix_vente, synchronise) VALUES ('v1', 'p1', 150, 1)");
  executer("INSERT INTO clients (id, boutique_id, nom, synchronise) VALUES ('c1', ?, 'Awa', 1)", [B]);
  executer(
    "INSERT INTO ventes (id, boutique_id, depot_id, numero, total_net, synchronise) VALUES ('ve1', ?, 'd1', 'VTE-1', 150, 1)",
    [B],
  );
  executer(
    "INSERT INTO lignes_vente (id, vente_id, variante_id, quantite, prix_unitaire, sous_total, synchronise) VALUES ('l1', 've1', 'v1', 1, 150, 150, 1)",
  );
  executer(
    "INSERT INTO mouvements_stock (id, variante_id, depot_id, type, quantite, synchronise) VALUES ('m1', 'v1', 'd1', 'entree', 10, 1)",
  );
  executer("INSERT INTO stocks (id, variante_id, depot_id, quantite) VALUES ('s1', 'v1', 'd1', 9)");
  executer("INSERT INTO parametres (id, boutique_id, cle, valeur, synchronise) VALUES ('pa1', ?, 'fabrication_propre', '1', 1)", [B]);
  executer("INSERT INTO parametres (id, boutique_id, cle, valeur, synchronise) VALUES ('pa2', ?, 'code_activation', 'X', 1)", [B]);
  // Une autre boutique sur le même poste : jamais touchée.
  executer("INSERT INTO ventes (id, boutique_id, depot_id, numero, total_net) VALUES ('ve2', 'b2', 'dx', 'VTE-2', 5)");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("reinitialiserLocalement", () => {
  beforeEach(async () => {
    await creerBaseDeTest();
    remplirBoutique();
  });

  it("« Effacer l'activité » garde articles, clients, dépôts et réglages", () => {
    const etat = reinitialiserLocalement({ boutiqueId: B, role: "Patron", niveau: "activite", estCaisse: false });
    expect(compter("ventes", "boutique_id = ?", [B])).toBe(0);
    expect(compter("lignes_vente")).toBe(0);
    expect(compter("mouvements_stock")).toBe(0);
    expect(compter("stocks")).toBe(0);
    expect(compter("produits")).toBe(1);
    expect(compter("variantes")).toBe(1);
    expect(compter("clients")).toBe(1);
    expect(compter("depots")).toBe(2);
    expect(compter("parametres")).toBe(2);
    expect(compter("boutiques")).toBe(1);
    expect(compter("ventes", "boutique_id = 'b2'")).toBe(1);
    expect(etat.generation).toBe(1);
    expect(etat.attente).toMatchObject({ generation: 1, niveau: "activite" });
  });

  it("« Tout effacer » ne garde que la boutique, le dépôt le plus ancien et le code d'activation", () => {
    const etat = reinitialiserLocalement({ boutiqueId: B, role: "Patron", niveau: "tout", estCaisse: false });
    expect(compter("produits")).toBe(0);
    expect(compter("variantes")).toBe(0);
    expect(compter("clients")).toBe(0);
    expect(unResultat<{ id: string }>("SELECT id FROM depots")?.id).toBe("d1");
    expect(compter("depots")).toBe(1);
    expect(unResultat<{ cle: string }>("SELECT cle FROM parametres")?.cle).toBe("code_activation");
    expect(compter("boutiques")).toBe(1);
    expect(etat.attente?.depotConserve).toBe("d1");
  });

  it("deux réinitialisations hors ligne : une seule à transmettre, au niveau le plus fort", () => {
    reinitialiserLocalement({ boutiqueId: B, role: "Patron", niveau: "tout", estCaisse: false });
    const etat = reinitialiserLocalement({ boutiqueId: B, role: "Patron", niveau: "activite", estCaisse: false });
    expect(etat.generation).toBe(2);
    expect(etat.attente).toMatchObject({ generation: 2, niveau: "tout", depotConserve: "d1" });
  });

  it("refusée à un autre rôle que Patron et sur une caisse branchée", () => {
    expect(() => reinitialiserLocalement({ boutiqueId: B, role: "Gérant", niveau: "tout", estCaisse: false })).toThrow(
      ReinitialisationInterditeError,
    );
    expect(() => reinitialiserLocalement({ boutiqueId: B, role: "Patron", niveau: "tout", estCaisse: true })).toThrow(
      ReinitialisationInterditeError,
    );
    expect(compter("ventes", "boutique_id = ?", [B])).toBe(1);
  });
});

/** Faux serveur : répond selon l'adresse appelée et garde la trace des appels. */
function fauxServeur(reponses: Record<string, () => { status: number; corps: unknown }>) {
  const appels: { url: string; corps: any }[] = [];
  const fetchMock = vi.fn(async (url: string, options: RequestInit = {}) => {
    const chemin = Object.keys(reponses).find((c) => String(url).includes(c))!;
    appels.push({ url: String(url), corps: options.body ? JSON.parse(String(options.body)) : null });
    const { status, corps } = reponses[chemin]();
    const reponse = {
      ok: status < 400,
      status,
      headers: new Headers(),
      json: async () => corps,
      clone: () => reponse,
    };
    return reponse;
  });
  vi.stubGlobal("fetch", fetchMock);
  return appels;
}

describe("synchroniser après une réinitialisation", () => {
  beforeEach(async () => {
    await creerBaseDeTest();
    remplirBoutique();
  });

  it("transmet d'abord la réinitialisation faite hors ligne, puis envoie la génération", async () => {
    reinitialiserLocalement({ boutiqueId: B, role: "Patron", niveau: "tout", estCaisse: false });
    executer("INSERT INTO clients (id, boutique_id, nom, synchronise) VALUES ('c9', ?, 'Nouveau', 0)", [B]);
    const appels = fauxServeur({
      "/sync/reinitialiser/": () => ({ status: 200, corps: { generation: 1, deja_faite: false } }),
      "/sync/push/": () => ({
        status: 200,
        corps: { resultats: [{ table: "clients.Client", enregistrement_id: "c9", statut: "synchronise" }] },
      }),
      "/sync/pull/": () => ({ status: 200, corps: { maintenant: "2026-12-14T10:00:00Z", tables: [] } }),
    });

    const resume = await synchroniser(SESSION);

    expect(resume.reinitialisation).toBe("transmise");
    expect(appels[0].url).toContain("/sync/reinitialiser/");
    expect(appels[0].corps).toMatchObject({ niveau: "tout", generation: 1, depot_conserve: "d1" });
    expect(appels[1].corps.generation).toBe(1);
    expect(appels[2].url).toContain("generation=1");
    expect(appels[2].url).not.toContain("depuis="); // tout relu après la réinitialisation
    expect(etatReinitialisation(B).attente).toBeNull();
  });

  it("suit une réinitialisation faite ailleurs : s'efface puis recharge tout", async () => {
    executer("INSERT INTO ventes (id, boutique_id, depot_id, numero, total_net, synchronise) VALUES ('ve3', ?, 'd1', 'VTE-3', 5, 0)", [B]);
    let pushs = 0;
    const appels = fauxServeur({
      "/sync/push/": () => {
        pushs++;
        return pushs === 1
          ? { status: 409, corps: { code: "boutique_reinitialisee", generation: 3 } }
          : { status: 200, corps: { resultats: [] } };
      },
      "/sync/pull/": () => ({
        status: 200,
        corps: {
          maintenant: "2026-12-14T10:00:00Z",
          tables: [{ table: "stock.Depot", enregistrements: [{ id: "d1", boutique: B, nom: "Magasin" }] }],
        },
      }),
    });

    const resume = await synchroniser(SESSION);

    expect(resume.reinitialisation).toBe("suivie");
    expect(etatReinitialisation(B).generation).toBe(3);
    expect(compter("ventes", "boutique_id = ?", [B])).toBe(0);
    expect(compter("produits")).toBe(0);
    expect(compter("depots")).toBe(1); // rechargé depuis le serveur
    expect(compter("boutiques")).toBe(1);
    const pull = appels.find((a) => a.url.includes("/sync/pull/"))!;
    expect(pull.url).toContain("generation=3");
    expect(pull.url).not.toContain("depuis=");
  });
});
