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

export default function VenteApresCoupure({
  active,
  valeur,
  onActive,
  onValeur,
}: {
  active: boolean;
  valeur: string;
  onActive: (active: boolean) => void;
  onValeur: (valeur: string) => void;
}) {
  const maintenant = new Date();
  const min = versChampLocal(new Date(maintenant.getTime() - JOURS_SAISIE_DIFFEREE * 24 * 3600_000));
  const max = versChampLocal(maintenant);
  return (
    <div className={`bloc-vente-apres-coupure${active ? " bloc-vente-apres-coupure--active" : ""}`}>
      <label className="case-vente-apres-coupure">
        <input
          type="checkbox"
          checked={active}
          onChange={(e) => onActive(e.target.checked)}
        />
        ⚡ Vente faite plus tôt (coupure)
      </label>
      {active && (
        <>
          <input
            type="datetime-local"
            className="champ-date-vente-apres-coupure"
            value={valeur}
            min={min}
            max={max}
            onChange={(e) => onValeur(e.target.value)}
            aria-label="Date et heure réelles de la vente"
          />
          <span className="sous-info">
            Comptée ce jour-là dans les rapports. Le numéro suit la date de saisie. {JOURS_SAISIE_DIFFEREE} jours au plus.
          </span>
        </>
      )}
    </div>
  );
}
