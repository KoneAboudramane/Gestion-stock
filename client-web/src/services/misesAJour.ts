import { BASE_URL } from "../api/transport";
import { estAppliMobile } from "../lib/appliAndroid";

declare const __VERSION_APP__: string;

/** Version publiée d'une appli (configuration/versions.py::version_json). */
export interface VersionPubliee {
  plateforme: string;
  plateforme_libelle: string;
  numero: string;
  nouveautes: string;
  importante: boolean;
  date: string;
  taille: number;
  fichier_present: boolean;
  url_telechargement: string;
}

export interface InfoMiseAJour {
  plateforme: string;
  installee: string;
  derniere: VersionPubliee | null;
  disponible: boolean;
}

/**
 * Seule l'appli Android s'installe : le site dans un navigateur se met à jour
 * tout seul (bandeau « Nouvelle version disponible → Recharger »).
 * Équivalent bureau : client-electron, IPC systeme:verifierMiseAJour.
 */
export async function verifierMiseAJour(): Promise<InfoMiseAJour | null> {
  if (!estAppliMobile) return null;
  const base = new URL(BASE_URL, window.location.origin).href.replace(/\/$/, "");
  const installee = __VERSION_APP__;
  const controle = new AbortController();
  const minuteur = setTimeout(() => controle.abort(), 10_000);
  try {
    const reponse = await fetch(`${base}/versions/derniere/?plateforme=android&version=${encodeURIComponent(installee)}`, {
      signal: controle.signal,
    });
    if (!reponse.ok) throw new Error(`Le serveur n'a pas répondu (${reponse.status}).`);
    const corps = (await reponse.json()) as { derniere: VersionPubliee | null; mise_a_jour_disponible: boolean };
    return { plateforme: "android", installee, derniere: corps.derniere, disponible: !!corps.mise_a_jour_disponible };
  } finally {
    clearTimeout(minuteur);
  }
}
