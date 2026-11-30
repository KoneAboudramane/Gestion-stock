import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ECHECS_ADMIN_AVANT_ATTENTE,
  appelerApi,
  connexion,
  connexionAdmin,
  etatConnexionAdmin,
  ouvrirSessionLocale,
  validerCodeAdmin,
  type Session,
} from "../../electron/services/auth";

/** Admins retenus sur ce poste pour entrer sans internet (lu sans appel réseau). */
function chargerAdminsDuPoste(): string[] {
  const chemin = path.join(app.getPath("userData"), "identifiants-admin-locaux.json");
  return fs.existsSync(chemin) ? Object.keys(JSON.parse(fs.readFileSync(chemin, "utf-8"))) : [];
}

// Connexion à l'Espace Admin : protection anti-essais appliquée par le moteur,
// messages clairs sans jamais dire si c'est le mot de passe ou le compte.

function reponse(corps: unknown, statut = 200) {
  return { ok: statut < 400, status: statut, headers: new Headers(), json: async () => corps, text: async () => JSON.stringify(corps) };
}

beforeEach(() => {
  for (const fichier of ["essais-espace-admin.json", "essais-connexion.json", "identifiants-admin-locaux.json"]) {
    fs.rmSync(path.join(app.getPath("userData"), fichier), { force: true });
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connexion à l'Espace Admin", () => {
  it(`après ${ECHECS_ADMIN_AVANT_ATTENTE} échecs : attente imposée, sans même interroger le serveur`, async () => {
    const fetchMock = vi.fn().mockResolvedValue(reponse({ autorise: false }));
    vi.stubGlobal("fetch", fetchMock);

    for (let i = 1; i < ECHECS_ADMIN_AVANT_ATTENTE; i++) {
      await expect(connexionAdmin("abou", "faux")).rejects.toThrow(/Accès refusé : identifiant ou mot de passe incorrect/);
    }
    await expect(connexionAdmin("abou", "faux")).rejects.toThrow(/réessayez dans 30 s/);
    const appelsAvant = fetchMock.mock.calls.length;
    await expect(connexionAdmin("abou", "bon")).rejects.toThrow(/Trop d'essais/);
    expect(fetchMock.mock.calls.length).toBe(appelsAvant);

    const etat = await etatConnexionAdmin();
    expect(etat.echecs).toBe(ECHECS_ADMIN_AVANT_ATTENTE);
    expect(etat.attenteSecondes).toBeGreaterThan(25);
  });

  it("réussite : compteur remis à zéro, admin retenu pour entrer sans internet", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reponse({ autorise: false })).mockResolvedValue(reponse({ autorise: true })));
    await expect(connexionAdmin("abou", "faux")).rejects.toThrow();
    expect(await connexionAdmin("abou", "AdminSolide123")).toEqual({ source: "serveur" });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const etat = await etatConnexionAdmin();
    expect(etat).toMatchObject({ serveurJoint: false, echecs: 0, adminsDuPoste: ["abou"] });
    expect(await connexionAdmin("abou", "AdminSolide123")).toEqual({ source: "poste" });
    await expect(connexionAdmin("abou", "faux")).rejects.toThrow(/vérifié sans internet/);
  });

  it("double vérification : étape du code, puis jeton joint aux actions admin et accès sans internet retenu", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reponse({ autorise: false, code_requis: true, jeton_etape: "etape-1" }))
      .mockResolvedValueOnce(reponse({ autorise: true, jeton_admin: "jeton-2fa" }))
      .mockResolvedValue(reponse({ access: "a", refresh: "r" }));
    vi.stubGlobal("fetch", fetchMock);

    // Mot de passe juste : pas un échec, on passe au code (pas encore retenu pour le hors-ligne).
    expect(await connexionAdmin("fatou", "AdminSolide123")).toEqual({ etape: "code", jetonEtape: "etape-1" });
    expect(chargerAdminsDuPoste()).not.toContain("fatou");

    expect(await validerCodeAdmin("fatou", "AdminSolide123", "etape-1", "123 456")).toEqual({ source: "serveur" });
    const [urlCode, optionsCode] = fetchMock.mock.calls[1];
    expect(String(urlCode)).toContain("/auth/verifier-acces-admin/code/");
    expect(JSON.parse(optionsCode.body)).toEqual({ jeton_etape: "etape-1", code: "123456" });
    expect(chargerAdminsDuPoste()).toContain("fatou");

    // Les appels suivants portent le jeton de double vérification.
    await appelerApi("/auth/lister-comptes/", { username: "fatou", password: "AdminSolide123" });
    const optionsSuivantes = fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1];
    expect(optionsSuivantes.headers["X-Jeton-Admin"]).toBe("jeton-2fa");
    expect((await etatConnexionAdmin()).echecs).toBe(0);
  });

  it("double vérification pas encore configurée : message du serveur, aucun échec compté", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(reponse({ autorise: false, configuration_requise: true, detail: "Configurez d'abord votre appli." })),
    );
    await expect(connexionAdmin("fatou", "AdminSolide123")).rejects.toThrow(/Configurez d'abord votre appli/);
    expect((await etatConnexionAdmin()).echecs).toBe(0);
  });

  it("sans internet, un compte jamais vérifié ici : message clair", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(connexionAdmin("inconnu", "x")).rejects.toThrow(/jamais été vérifié en ligne sur cet ordinateur/);
  });
});

describe("connexion d'un compte de la boutique", () => {
  const SESSION = { username: "awa", boutiqueId: "b1", boutiqueNom: "Boutique Awa", accessToken: "", refreshToken: "" } as Session;

  it("mauvais mot de passe : message clair, puis attente ; une coupure d'internet ne compte pas", async () => {
    ouvrirSessionLocale("awa", "BonSecret-2026", SESSION);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    // Coupure d'internet + compte inconnu : pas compté comme un essai raté.
    await expect(connexion("inconnu", "x")).rejects.toThrow(/aucune connexion hors-ligne/);

    for (let i = 1; i < ECHECS_ADMIN_AVANT_ATTENTE; i++) {
      await expect(connexion("awa", "faux")).rejects.toThrow(/Mot de passe incorrect \(vérifié sans internet\)/);
    }
    await expect(connexion("awa", "faux")).rejects.toThrow(/réessayez dans 30 s/);
    await expect(connexion("awa", "BonSecret-2026")).rejects.toThrow(/Trop d'essais/);
  });

  it("en ligne, identifiants refusés par le serveur : « Identifiant ou mot de passe incorrect »", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(reponse({ detail: "Aucun compte actif n'a été trouvé avec les identifiants fournis" }, 401)),
    );
    await expect(connexion("awa", "faux")).rejects.toThrow(/^Identifiant ou mot de passe incorrect\./);
  });
});
