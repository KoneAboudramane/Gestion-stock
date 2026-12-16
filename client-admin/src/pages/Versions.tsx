import { type FormEvent, useState } from "react";

import { api, ErreurApi } from "../api";
import { Chargement, Erreur } from "../composants/Commun";
import { dateHeure } from "../format";
import { useChargement } from "../useChargement";

/**
 * Versions des applis installables (configuration.VersionAppli) : publier une
 * nouvelle version, que les applis signalent au Patron. Il télécharge s'il
 * veut ; rien n'est jamais bloqué. Réservé au superuser.
 */

type Plateforme = "windows" | "android" | "mac";

interface DerniereVersion {
  plateforme: Plateforme;
  plateforme_libelle: string;
  numero: string;
  nouveautes: string;
  importante: boolean;
  date: string;
  taille: number;
  fichier_present: boolean;
  url_telechargement: string;
}

interface VersionPubliee {
  id: string;
  plateforme: Plateforme;
  plateforme_libelle: string;
  numero: string;
  nouveautes: string;
  importante: boolean;
  taille: number;
  fichier_present: boolean;
  date: string;
  publiee_par: string;
}

interface Etat {
  dernieres: Record<Plateforme, DerniereVersion | null>;
  versions: VersionPubliee[];
}

const PLATEFORMES: { cle: Plateforme; libelle: string; extension: string }[] = [
  { cle: "windows", libelle: "Windows (PC)", extension: ".exe" },
  { cle: "android", libelle: "Android (téléphone)", extension: ".apk" },
  { cle: "mac", libelle: "Mac", extension: ".dmg" },
];

function taille(octets: number): string {
  if (!octets) return "—";
  if (octets < 1024 * 1024) return `${Math.max(1, Math.round(octets / 1024))} Ko`;
  return `${(octets / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}

interface Saisie {
  plateforme: Plateforme;
  numero: string;
  nouveautes: string;
  importante: boolean;
  source: "envoi" | "depose";
  fichier: File | null;
  nomDepose: string;
}

const SAISIE_VIDE: Saisie = {
  plateforme: "windows",
  numero: "",
  nouveautes: "",
  importante: false,
  source: "envoi",
  fichier: null,
  nomDepose: "",
};

export default function Versions() {
  const { donnees, setDonnees, erreur: erreurChargement, enCours, recharger } = useChargement(() =>
    api<Etat>("/admin/versions/"),
  );
  const [saisie, setSaisie] = useState<Saisie>(SAISIE_VIDE);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [envoi, setEnvoi] = useState(false);
  // Remet le champ fichier à zéro après une publication.
  const [cleFichier, setCleFichier] = useState(0);

  if (erreurChargement) return <Erreur message={erreurChargement} reessayer={recharger} />;
  if (enCours || !donnees) return <Chargement />;

  const derniere = donnees.dernieres[saisie.plateforme];
  const extension = PLATEFORMES.find((p) => p.cle === saisie.plateforme)?.extension ?? "";

  function maj<K extends keyof Saisie>(cle: K, valeur: Saisie[K]) {
    setSaisie((s) => ({ ...s, [cle]: valeur }));
    setErreurs((e) => ({ ...e, [cle === "nomDepose" ? "nom_fichier_depose" : cle]: "" }));
    setMessage("");
  }

  async function publier(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    setErreurs({});
    setMessage("");
    if (!saisie.numero.trim()) return setErreurs({ numero: "Indiquez le numéro de la version, ex. 3.1.0." });
    if (saisie.source === "envoi" && !saisie.fichier) return setErreurs({ fichier: "Choisissez le fichier d'installation." });
    if (saisie.source === "depose" && !saisie.nomDepose.trim()) {
      return setErreurs({ nom_fichier_depose: "Indiquez le nom du fichier déposé sur le serveur." });
    }
    const corps = new FormData();
    corps.append("plateforme", saisie.plateforme);
    corps.append("numero", saisie.numero.trim());
    corps.append("nouveautes", saisie.nouveautes.trim());
    corps.append("importante", saisie.importante ? "true" : "false");
    if (saisie.source === "envoi" && saisie.fichier) corps.append("fichier", saisie.fichier);
    if (saisie.source === "depose") corps.append("nom_fichier_depose", saisie.nomDepose.trim());
    setEnvoi(true);
    try {
      setDonnees(await api<Etat>("/admin/versions/", { method: "POST", body: corps }));
      setMessage(
        `Version ${saisie.numero.trim()} publiée : les applis ${
          PLATEFORMES.find((p) => p.cle === saisie.plateforme)?.libelle ?? ""
        } la signaleront à la prochaine connexion.`,
      );
      setSaisie({ ...SAISIE_VIDE, plateforme: saisie.plateforme });
      setCleFichier((n) => n + 1);
    } catch (err) {
      const champs = err instanceof ErreurApi ? err.champs : {};
      setErreurs(champs);
      setErreur(
        err instanceof ErreurApi && err.statut === 413
          ? "Fichier trop lourd pour le serveur : déposez-le dans le dossier des téléchargements, puis choisissez « Fichier déjà sur le serveur »."
          : Object.keys(champs).length
            ? "Corrigez les champs signalés en rouge."
            : (err as Error).message,
      );
    } finally {
      setEnvoi(false);
    }
  }

  async function retirer(v: VersionPubliee) {
    if (!window.confirm(`Retirer la version ${v.numero} (${v.plateforme_libelle}) ? Les applis ne la proposeront plus.`)) return;
    try {
      setDonnees(await api<Etat>(`/admin/versions/?id=${v.id}`, { method: "DELETE" }));
    } catch (err) {
      setErreur((err as Error).message);
    }
  }

  return (
    <div className="pile">
      <p className="aide">
        Les applis comparent leur version à la dernière publiée ici et la signalent au Patron, qui la télécharge s'il
        le souhaite. Rien n'est jamais bloqué. Le site web, lui, se met à jour tout seul.
      </p>

      <section className="carte carte-tableau">
        <h3>Versions en ligne</h3>
        <div className="defilement-tableau">
          <table className="tableau">
            <thead>
              <tr>
                <th>Plateforme</th>
                <th>Dernière version</th>
                <th>Publiée le</th>
                <th>Taille</th>
                <th>Téléchargement</th>
              </tr>
            </thead>
            <tbody>
              {PLATEFORMES.map((p) => {
                const v = donnees.dernieres[p.cle];
                return (
                  <tr key={p.cle}>
                    <td>
                      <strong>{p.libelle}</strong>
                    </td>
                    <td>
                      {v ? (
                        <>
                          {v.numero}
                          {v.importante && <span className="badge badge-orange marge-badge">Importante</span>}
                        </>
                      ) : (
                        <span className="aide">Aucune</span>
                      )}
                    </td>
                    <td>{v ? dateHeure(v.date) : "—"}</td>
                    <td>{v ? taille(v.taille) : "—"}</td>
                    <td>
                      {v ? (
                        v.fichier_present ? (
                          <a href={v.url_telechargement}>{`/telecharger/${p.cle}/`}</a>
                        ) : (
                          <span className="badge badge-rouge">Fichier introuvable</span>
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <form className="carte formulaire pile" onSubmit={publier}>
        <h3>Publier une nouvelle version</h3>
        {erreur && <div className="message-erreur">{erreur}</div>}
        {message && <div className="message-succes">{message}</div>}
        <div className="grille-champs">
          <label>
            Plateforme
            <select value={saisie.plateforme} onChange={(e) => maj("plateforme", e.target.value as Plateforme)}>
              {PLATEFORMES.map((p) => (
                <option key={p.cle} value={p.cle}>
                  {p.libelle}
                </option>
              ))}
            </select>
            <small className="aide">Version actuelle : {derniere ? derniere.numero : "aucune"}</small>
          </label>
          <label>
            Numéro de la version
            <input
              value={saisie.numero}
              onChange={(e) => maj("numero", e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder={derniere ? `plus grand que ${derniere.numero}` : "ex. 3.1.0"}
            />
            {erreurs.numero && <small className="erreur-champ">{erreurs.numero}</small>}
          </label>
        </div>
        <label className="champ-plein">
          Nouveautés (affichées au Patron)
          <textarea
            rows={4}
            value={saisie.nouveautes}
            onChange={(e) => maj("nouveautes", e.target.value)}
            placeholder={"Une nouveauté par ligne, en mots simples. Ex. :\nPaiement de l'abonnement en ligne\nNuméro du payeur dans « J'ai payé »"}
          />
        </label>

        <fieldset className="choix-source-version">
          <legend>Fichier d'installation ({extension})</legend>
          <label className="interrupteur">
            <input type="radio" checked={saisie.source === "envoi"} onChange={() => maj("source", "envoi")} />
            L'envoyer depuis cet ordinateur
          </label>
          <label className="interrupteur">
            <input type="radio" checked={saisie.source === "depose"} onChange={() => maj("source", "depose")} />
            Fichier déjà déposé sur le serveur (dossier des téléchargements)
          </label>
          {saisie.source === "envoi" ? (
            <label className="champ-plein">
              <input
                key={cleFichier}
                type="file"
                accept={extension}
                onChange={(e) => maj("fichier", e.target.files?.[0] ?? null)}
              />
              {saisie.fichier && <small className="aide">{`${saisie.fichier.name} · ${taille(saisie.fichier.size)}`}</small>}
              {(erreurs.fichier || erreurs.non_field_errors) && (
                <small className="erreur-champ">{erreurs.fichier || erreurs.non_field_errors}</small>
              )}
            </label>
          ) : (
            <label className="champ-plein">
              Nom du fichier
              <input
                value={saisie.nomDepose}
                onChange={(e) => maj("nomDepose", e.target.value)}
                placeholder={`ex. nafa-boutik-${saisie.numero || "3.1.0"}${extension}`}
              />
              {erreurs.nom_fichier_depose && <small className="erreur-champ">{erreurs.nom_fichier_depose}</small>}
            </label>
          )}
        </fieldset>

        <label className="interrupteur">
          <input type="checkbox" checked={saisie.importante} onChange={(e) => maj("importante", e.target.checked)} />
          Mise à jour importante (signalée plus fort, sans jamais bloquer l'appli)
        </label>

        <div className="actions">
          <button type="submit" className="bouton-principal" disabled={envoi}>
            {envoi ? "Envoi en cours…" : "Publier la version"}
          </button>
        </div>
      </form>

      <section className="carte carte-tableau">
        <h3>Historique des versions</h3>
        {donnees.versions.length === 0 ? (
          <p className="vide">Aucune version publiée.</p>
        ) : (
          <div className="defilement-tableau">
            <table className="tableau">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Plateforme</th>
                  <th>Version</th>
                  <th>Nouveautés</th>
                  <th>Taille</th>
                  <th>Par</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {donnees.versions.map((v) => (
                  <tr key={v.id}>
                    <td>{dateHeure(v.date)}</td>
                    <td>{v.plateforme_libelle}</td>
                    <td>
                      <strong>{v.numero}</strong>
                      {v.importante && <span className="badge badge-orange marge-badge">Importante</span>}
                      {!v.fichier_present && <span className="badge badge-rouge marge-badge">Fichier introuvable</span>}
                    </td>
                    <td className="nouveautes-version">{v.nouveautes || "—"}</td>
                    <td>{taille(v.taille)}</td>
                    <td>{v.publiee_par || "—"}</td>
                    <td>
                      <button type="button" className="lien-danger" onClick={() => retirer(v)}>
                        Retirer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
