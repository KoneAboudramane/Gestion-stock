import { type FormEvent, useState } from "react";

import { api, ErreurApi } from "../api";
import { Chargement, Erreur } from "./Commun";
import { montant } from "../format";
import { useChargement } from "../useChargement";

/** Tarifs d'abonnement hors XOF (comptes.GrilleTarifaire) : une boutique paie dans la devise de son pays. */

const PRIX = [
  ["prix_mensuel_essentiel", "Essentiel / mois"],
  ["prix_mensuel_pro", "Pro / mois"],
  ["prix_mensuel_option_en_ligne", "🌐 En ligne / mois"],
  ["prix_mensuel_option_reseau", "📶 Réseau / mois"],
  ["prix_mensuel_option_mobile", "📱 Mobile / mois"],
] as const;

type ClePrix = (typeof PRIX)[number][0];

interface Grille extends Record<ClePrix, string | null> {
  devise: string;
  pays: string[];
}

interface Etat {
  grilles: Grille[];
  devises: { code: string; libelle: string; pays: string[] }[];
}

const VIDE: Record<ClePrix, string> = {
  prix_mensuel_essentiel: "",
  prix_mensuel_pro: "",
  prix_mensuel_option_en_ligne: "",
  prix_mensuel_option_reseau: "",
  prix_mensuel_option_mobile: "",
};

export default function GrillesAutresDevises() {
  const {
    donnees,
    setDonnees,
    erreur: erreurChargement,
    enCours,
    recharger,
  } = useChargement(() => api<Etat>("/admin/grilles-tarifaires/"));
  const [devise, setDevise] = useState("");
  const [prix, setPrix] = useState<Record<ClePrix, string>>(VIDE);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  if (erreurChargement)
    return <Erreur message={erreurChargement} reessayer={recharger} />;
  if (enCours || !donnees) return <Chargement />;

  const existantes = new Set(donnees.grilles.map((g) => g.devise));

  function modifier(g: Grille) {
    setDevise(g.devise);
    setPrix(
      Object.fromEntries(PRIX.map(([cle]) => [cle, g[cle] ?? ""])) as Record<
        ClePrix,
        string
      >,
    );
    setErreur("");
  }

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!devise) return;
    setEnvoi(true);
    setErreur("");
    try {
      const corps = {
        devise,
        ...Object.fromEntries(PRIX.map(([cle]) => [cle, prix[cle] || null])),
      };
      setDonnees(
        await api<Etat>("/admin/grilles-tarifaires/", {
          method: "PUT",
          body: JSON.stringify(corps),
        }),
      );
      setDevise("");
      setPrix(VIDE);
    } catch (err) {
      const champs = err instanceof ErreurApi ? err.champs : {};
      setErreur(Object.values(champs)[0] ?? (err as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  async function supprimer(code: string) {
    if (
      !window.confirm(
        `Supprimer les tarifs en ${code} ? Les boutiques qui paient dans cette devise ne verront plus de tarif.`,
      )
    )
      return;
    try {
      setDonnees(
        await api<Etat>(
          `/admin/grilles-tarifaires/?devise=${encodeURIComponent(code)}`,
          { method: "DELETE" },
        ),
      );
    } catch (err) {
      setErreur((err as Error).message);
    }
  }

  return (
    <section className="carte">
      <h3>Tarifs dans les autres devises</h3>
      <p className="aide">
        Une boutique paie dans la devise de son pays. Sans grille pour sa
        devise, aucun tarif ne lui est affiché (elle passe par WhatsApp). Les
        remises sur 3, 6 et 12 mois sont celles du dessus.
      </p>

      {donnees.grilles.length > 0 && (
        <table className="tableau tableau-compact">
          <thead>
            <tr>
              <th>Devise</th>
              {PRIX.map(([cle, libelle]) => (
                <th key={cle} className="nombre">
                  {libelle}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {donnees.grilles.map((g) => (
              <tr key={g.devise}>
                <td>
                  <strong>{g.devise}</strong>
                  <small className="sous-ligne">{g.pays.join(", ")}</small>
                </td>
                {PRIX.map(([cle]) => (
                  <td key={cle} className="nombre">
                    {g[cle] ? montant(g[cle], g.devise) : "—"}
                  </td>
                ))}
                <td className="actions-ligne">
                  <button
                    type="button"
                    className="lien"
                    onClick={() => modifier(g)}
                  >
                    Modifier
                  </button>
                  <button
                    type="button"
                    className="lien lien-danger"
                    onClick={() => supprimer(g.devise)}
                  >
                    Supprimer
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <form className="formulaire" onSubmit={enregistrer}>
        <div className="grille-champs">
          <label>
            Devise
            <select
              value={devise}
              onChange={(e) => setDevise(e.target.value)}
              required
            >
              <option value="">Choisir…</option>
              {donnees.devises.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.libelle}
                  {existantes.has(d.code) ? " (déjà saisie)" : ""}
                </option>
              ))}
            </select>
            {devise && (
              <small className="aide">
                {donnees.devises
                  .find((d) => d.code === devise)
                  ?.pays.join(", ")}
              </small>
            )}
          </label>
          {PRIX.map(([cle, libelle]) => (
            <label key={cle}>
              {libelle} {devise && `(${devise})`}
              <input
                inputMode="decimal"
                value={prix[cle]}
                onChange={(e) => {
                  const valeur = e.target.value
                    .replace(/[^0-9.,]/g, "")
                    .replace(",", ".");
                  setPrix((p) => ({ ...p, [cle]: valeur }));
                }}
              />
            </label>
          ))}
        </div>
        {erreur && <Erreur message={erreur} />}
        <div className="actions">
          <button
            type="submit"
            className="bouton-principal"
            disabled={envoi || !devise}
          >
            {envoi
              ? "Enregistrement…"
              : existantes.has(devise)
                ? `Mettre à jour les tarifs en ${devise}`
                : "Ajouter cette grille"}
          </button>
        </div>
      </form>
    </section>
  );
}
