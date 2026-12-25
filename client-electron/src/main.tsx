import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import BoutonAgrandirModales from "./components/BoutonAgrandirModales";
import EcranBienvenue from "./components/EcranBienvenue";
import { initialiserTheme } from "./lib/theme";
import "./index.css";
import "../../partage/styles/admin.css";
import "../../partage/styles/caisse-photos.css";
import "../../partage/styles/apparence.css";

initialiserTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <BoutonAgrandirModales />
    <EcranBienvenue />
  </React.StrictMode>,
);
