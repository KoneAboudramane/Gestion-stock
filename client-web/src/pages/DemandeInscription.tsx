import { useState } from "react";

import { api } from "../api";
import PanneauMarque from "../components/PanneauMarque";
import { PAYS } from "../lib/pays";

/**
 * « Créer ma boutique » depuis le navigateur : le patron dépose une demande
 * (comptes.DemandeInscription). Rien n'est créé avant que l'administrateur
 * l'approuve dans le site d'administration (page Inscriptions) ; le patron
 * reçoit alors un email et peut se connecter avec l'identifiant choisi ici.
 */
export default function DemandeInscription({ allerConnexion }: { allerConnexion: () => void }) {
  const [boutiqueNom, setBoutiqueNom] = useState("");
  const [boutiqueTelephone, setBoutiqueTelephone] = useState("");
  const [boutiqueAdresse, setBoutiqueAdresse] = useState("");
  const [pays, setPays] = useState("CI");
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [afficherMotDePasse, setAfficherMotDePasse] = useState(false);
  const [formule, setFormule] = useState<"essentiel" | "pro">("essentiel");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [envoyee, setEnvoyee] = useState(false);

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    if (password !== confirmation) {
      setErreur("Les deux mots de passe ne sont pas identiques.");
      return;
    }
    if (password.length < 8) {
      setErreur("Le mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    setEnCours(true);
    try {
      const resultat = await api.auth.inscription({
        boutiqueNom: boutiqueNom.trim(),
        boutiqueTelephone: boutiqueTelephone.trim(),
        boutiqueAdresse: boutiqueAdresse.trim(),
        pays,
        prenom: prenom.trim(),
        nom: nom.trim(),
        telephone: telephone.trim(),
        email: email.trim(),
        username: username.trim(),
        password,
        formule,
      });
      if (resultat.succes) setEnvoyee(true);
      else setErreur(resultat.message);
    } finally {
      setEnCours(false);
    }
  }

  if (envoyee) {
    return (
      <div className="ecran-auth">
        <PanneauMarque />
        <div className="panneau-formulaire">
          <div className="carte-auth">
            <h1>Demande envoyée ✅</h1>
            <p className="sous-titre">
              Votre demande pour « {boutiqueNom.trim()} » a bien été reçue. Nous la vérifions et vous recevrez un email à{" "}
              <strong>{email.trim()}</strong> dès que votre boutique sera ouverte.
            </p>
            <p className="note-aide">
              Vous pourrez alors vous connecter avec l'identifiant <strong>{username.trim()}</strong> et le mot de passe
              choisi.
            </p>
            <button type="button" onClick={allerConnexion}>
              Retour à la connexion
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ecran-auth">
      <PanneauMarque />
      <div className="panneau-formulaire">
        <form onSubmit={soumettre} className="carte-auth carte-demande-inscription">
          <h1>Créer ma boutique</h1>
          <p className="sous-titre">
            Remplissez ce formulaire : votre boutique sera ouverte après vérification, et vous serez prévenu par email.
          </p>

          {erreur && <div className="message-erreur">{erreur}</div>}

          <h2 className="titre-rubrique-inscription">🏪 Votre boutique</h2>
          <label>
            Nom de la boutique *
            <input value={boutiqueNom} onChange={(e) => setBoutiqueNom(e.target.value)} required autoFocus />
          </label>
          <label>
            Pays *
            <select value={pays} onChange={(e) => setPays(e.target.value)} required>
              {PAYS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.nom}
                </option>
              ))}
            </select>
          </label>
          <div className="ligne-champs-inscription">
            <label>
              Téléphone de la boutique
              <input type="tel" value={boutiqueTelephone} onChange={(e) => setBoutiqueTelephone(e.target.value)} />
            </label>
            <label>
              Adresse
              <input value={boutiqueAdresse} onChange={(e) => setBoutiqueAdresse(e.target.value)} />
            </label>
          </div>

          <h2 className="titre-rubrique-inscription">👤 Vous, le patron</h2>
          <div className="ligne-champs-inscription">
            <label>
              Prénom
              <input value={prenom} onChange={(e) => setPrenom(e.target.value)} autoComplete="given-name" />
            </label>
            <label>
              Nom
              <input value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="family-name" />
            </label>
          </div>
          <div className="ligne-champs-inscription">
            <label>
              Téléphone
              <input type="tel" value={telephone} onChange={(e) => setTelephone(e.target.value)} autoComplete="tel" />
            </label>
            <label>
              Email *
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
          </div>

          <h2 className="titre-rubrique-inscription">🔑 Votre compte</h2>
          <label>
            Nom d'utilisateur *
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </label>
          <div className="ligne-champs-inscription">
            <label>
              Mot de passe *
              <input
                type={afficherMotDePasse ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </label>
            <label>
              Confirmer *
              <input
                type={afficherMotDePasse ? "text" : "password"}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                autoComplete="new-password"
                required
              />
            </label>
          </div>
          <label className="case-retenir-identifiant">
            <input type="checkbox" checked={afficherMotDePasse} onChange={(e) => setAfficherMotDePasse(e.target.checked)} />{" "}
            Afficher les mots de passe
          </label>

          <h2 className="titre-rubrique-inscription">💳 Formule</h2>
          <div className="choix-formule-inscription">
            <label className={`option-formule-inscription${formule === "essentiel" ? " option-formule-inscription--choisie" : ""}`}>
              <input type="radio" name="formule" checked={formule === "essentiel"} onChange={() => setFormule("essentiel")} />
              <span>
                <strong>Essentiel</strong>
                <small>Caisse, stock, achats, clients. Options à ajouter plus tard si besoin.</small>
              </span>
            </label>
            <label className={`option-formule-inscription${formule === "pro" ? " option-formule-inscription--choisie" : ""}`}>
              <input type="radio" name="formule" checked={formule === "pro"} onChange={() => setFormule("pro")} />
              <span>
                <strong>Pro</strong>
                <small>Tout compris : options En ligne, Réseau et Mobile.</small>
              </span>
            </label>
          </div>

          <button type="submit" disabled={enCours}>
            {enCours ? "Envoi…" : "Envoyer ma demande"}
          </button>
          <button type="button" className="lien" onClick={allerConnexion}>
            J'ai déjà un compte : me connecter
          </button>
        </form>
      </div>
    </div>
  );
}
