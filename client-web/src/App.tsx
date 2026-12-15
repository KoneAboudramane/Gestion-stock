import { useEffect, useState } from "react";

import { api } from "./api";
import type { Session } from "./api";
import EcranVerrouillage from "./components/EcranVerrouillage";
import MiseAJourDisponible from "./components/MiseAJourDisponible";
import { DeviseProvider } from "./contexts/DeviseContext";
import { LogoProvider } from "./contexts/LogoContext";
import { NomBoutiqueProvider } from "./contexts/NomBoutiqueContext";
import { useSession } from "./contexts/SessionContext";
import { SynchroProvider } from "./contexts/SynchroContext";
import { useDelaiVerrouillage, VerrouillageProvider } from "./contexts/VerrouillageContext";
import { useInactivite } from "./hooks/useInactivite";
import AccesCreationBoutique from "./pages/AccesCreationBoutique";
import DemandeInscription from "./pages/DemandeInscription";
import ChoisirMotDePasse from "./pages/ChoisirMotDePasse";
import Connexion from "./pages/Connexion";
import Shell from "./pages/Shell";

type Ecran = "chargement" | "connexion" | "accesCreation" | "demandeInscription" | "shell";

/** Ne rend rien : arme juste le minuteur d'inactivité pour verrouiller Shell (voir contexts/VerrouillageContext.tsx). */
function GestionnaireInactivite({ actif, onInactif }: { actif: boolean; onInactif: () => void }) {
  const delaiMinutes = useDelaiVerrouillage();
  useInactivite(delaiMinutes > 0 ? delaiMinutes * 60_000 : 0, actif, onInactif);
  return null;
}

export default function App() {
  const { session, definirSession } = useSession();
  const [ecran, setEcran] = useState<Ecran>("chargement");
  const [verrouille, setVerrouille] = useState(false);
  /** Mot de passe provisoire : « Plus tard » (sans internet) laisse entrer jusqu'à la prochaine connexion. */
  const [changementReporte, setChangementReporte] = useState(false);

  useEffect(() => {
    if (!session) {
      setEcran("connexion");
      return;
    }
    // Une session restaurée depuis localStorage peut être périmée (mot de passe
    // changé ailleurs, jeton de rafraîchissement expiré) : on la vérifie avant de
    // lui faire confiance — mais seulement si un réseau est disponible. Hors-ligne
    // au démarrage (ou serveur injoignable), on fait confiance à la session en
    // cache, comme le client Electron avec son repli identifiants-locaux.json.
    if (!navigator.onLine) {
      setEcran("shell");
      return;
    }
    // Profite du même appel pour rafraîchir rôle/permissions/dépôt (figés
    // dans le JWT depuis la dernière connexion) : un changement de
    // permission côté serveur s'applique ainsi sans déconnexion/reconnexion.
    api.auth
      .rafraichirPermissions(session)
      .then((sessionMiseAJour) => {
        if (sessionMiseAJour) {
          definirSession(sessionMiseAJour);
          setEcran("shell");
        } else {
          definirSession(null);
          setEcran("connexion");
        }
      })
      .catch(() => setEcran("shell"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function surConnecte(s: Session) {
    definirSession(s);
    setEcran("shell");
    api.auth.rafraichirPermissions(s).then((m) => m && definirSession(m)).catch(() => {});
  }

  function surDeconnexion() {
    definirSession(null);
    setVerrouille(false);
    setChangementReporte(false);
    setEcran("connexion");
  }

  function surDeverrouille(s: Session) {
    definirSession(s);
    setVerrouille(false);
  }

  let contenu;
  if (ecran === "chargement") {
    contenu = <div className="ecran-chargement">Chargement…</div>;
  } else if (ecran === "connexion") {
    contenu = (
      <Connexion
        onConnecte={surConnecte}
        allerAccesCreation={() => setEcran("accesCreation")}
        allerDemandeInscription={() => setEcran("demandeInscription")}
      />
    );
  } else if (ecran === "demandeInscription") {
    contenu = <DemandeInscription allerConnexion={() => setEcran("connexion")} />;
  } else if (ecran === "accesCreation") {
    contenu = <AccesCreationBoutique allerConnexion={() => setEcran("connexion")} />;
  } else if (session?.doitChangerMotDePasse && !changementReporte) {
    contenu = (
      <ChoisirMotDePasse
        session={session}
        onTermine={definirSession}
        onPlusTard={() => setChangementReporte(true)}
        onDeconnexion={surDeconnexion}
      />
    );
  } else {
    contenu = (
      <DeviseProvider boutiqueId={session!.boutiqueId}>
        <LogoProvider boutiqueId={session!.boutiqueId}>
          <NomBoutiqueProvider boutiqueId={session!.boutiqueId} nomInitial={session!.boutiqueNom}>
            <VerrouillageProvider boutiqueId={session!.boutiqueId}>
              <SynchroProvider session={session!}>
                <GestionnaireInactivite actif={!verrouille} onInactif={() => setVerrouille(true)} />
                <Shell session={session!} onDeconnexion={surDeconnexion} onVerrouiller={() => setVerrouille(true)} />
                {verrouille && (
                  <EcranVerrouillage session={session!} onDeverrouille={surDeverrouille} onDeconnexion={surDeconnexion} />
                )}
              </SynchroProvider>
            </VerrouillageProvider>
          </NomBoutiqueProvider>
        </LogoProvider>
      </DeviseProvider>
    );
  }

  return (
    <>
      <MiseAJourDisponible />
      {contenu}
    </>
  );
}
