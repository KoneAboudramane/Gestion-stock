import { useRef } from "react";
import Icone from "./Icone";

/**
 * Caisse → vente faite pendant une coupure de courant (notée sur papier), saisie
 * après coup avec sa date et son heure réelles. Droit « saisir_vente_differee »
 * (le patron l'a toujours). 7 jours en arrière au plus, jamais dans le futur :
 * le moteur revérifie (services/ventes.ts::verifierDateVente). Le choix reste
 * coché d'une vente à l'autre, pour saisir d'affilée tout le cahier.
 */
export const JOURS_SAISIE_DIFFEREE = 7;

function versChampLocal(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}

/** Valeur du champ (heure locale) → ISO pour le moteur ; null si vide ou invalide. */
export function dateVenteIso(valeurChamp: string): string | null {
  if (!valeurChamp) return null;
  const date = new Date(valeurChamp);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Message d'erreur si la date choisie sort des bornes, sinon null. */
export function erreurDateVente(valeurChamp: string, maintenant = new Date()): string | null {
  const iso = dateVenteIso(valeurChamp);
  if (!iso) return "Indiquez la date et l'heure de la vente faite pendant la coupure.";
  const instant = Date.parse(iso);
  if (instant > maintenant.getTime()) return "La date de la vente ne peut pas être dans le futur.";
  if (instant < maintenant.getTime() - JOURS_SAISIE_DIFFEREE * 24 * 3600_000) {
    return `Une vente faite pendant une coupure se saisit dans les ${JOURS_SAISIE_DIFFEREE} jours.`;
  }
  return null;
}

/**
 * Écart (ms) sous lequel une date choisie est considérée comme « maintenant » :
 * le champ s'ouvre prérempli à l'heure actuelle (à la minute près) ; si le
 * vendeur confirme sans la changer, c'est une vente normale, pas une saisie
 * différée.
 */
const MARGE_MAINTENANT_MS = 2 * 60_000;

/** Vrai si la valeur du champ est une vraie date passée (vente saisie après coup). */
export function estDateDifferee(valeurChamp: string, maintenant = new Date()): boolean {
  const iso = dateVenteIso(valeurChamp);
  if (!iso) return valeurChamp !== "";
  return maintenant.getTime() - Date.parse(iso) > MARGE_MAINTENANT_MS;
}

/** « 10/12 à 14:30 », pour le bouton Confirmer. */
export function libelleDateVente(valeurChamp: string): string {
  const iso = dateVenteIso(valeurChamp);
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} à ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Caisse → « Date de la vente », à la place du bouton « Vente d'une coupure »
 * (à côté de « Passer commande »). UNE case de taille fixe (demande du
 * 2026-12-13 : elle ne doit pas changer de forme) : « 📅 Aujourd'hui », puis
 * « 📅 12/12 à 14:30 » + ✕ une fois la date choisie — seule la couleur change.
 * Un clic ouvre directement le calendrier : le vrai champ date+heure est
 * caché sous la case (showPicker). Valeur vide = vente du moment ; la caisse
 * remet le champ à vide après chaque vente.
 */
export function ChampDateVente({
  valeur,
  onValeur,
  disabled,
}: {
  valeur: string;
  onValeur: (valeur: string) => void;
  disabled?: boolean;
}) {
  const champRef = useRef<HTMLInputElement>(null);
  const maintenant = new Date();
  const min = versChampLocal(new Date(maintenant.getTime() - JOURS_SAISIE_DIFFEREE * 24 * 3600_000));
  const max = versChampLocal(maintenant);
  const choisie = estDateDifferee(valeur);

  function ouvrirCalendrier() {
    const champ = champRef.current;
    if (!champ) return;
    try {
      champ.showPicker();
    } catch {
      // Navigateur sans showPicker : on donne au moins le curseur au champ.
      champ.focus();
    }
  }

  return (
    <div className={`champ-date-vente${choisie ? " champ-date-vente--choisie" : ""}`}>
      <button
        type="button"
        className="bouton-mettre-en-commande champ-date-vente-bouton"
        disabled={disabled}
        title={`Date de la vente : choisir une date passée (coupure, oubli…), ${JOURS_SAISIE_DIFFEREE} jours au plus. Comptée ce jour-là dans les rapports ; le numéro suit la date de saisie.`}
        onClick={ouvrirCalendrier}
      >
        <Icone nom="calendrier" /> {choisie ? libelleDateVente(valeur).replace(" à ", " ") : "Aujourd'hui"}
      </button>
      <input
        ref={champRef}
        type="datetime-local"
        className="champ-date-vente-cache"
        tabIndex={-1}
        aria-label="Date et heure réelles de la vente"
        value={valeur || max}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => onValeur(e.target.value)}
      />
      {choisie && (
        <button
          type="button"
          className="lien champ-date-vente-retour"
          disabled={disabled}
          title="Revenir à aujourd'hui"
          aria-label="Revenir à aujourd'hui"
          onClick={() => onValeur("")}
        >
          <Icone nom="fermer" />
        </button>
      )}
    </div>
  );
}
