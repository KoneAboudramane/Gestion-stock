/**
 * Signature « ad hoc » de l'appli Mac (sans certificat Apple), appelée par
 * electron-builder après son étape de signature (build.afterSign dans package.json).
 *
 * Sans certificat (CSC_IDENTITY_AUTO_DISCOVERY=false dans le workflow GitHub),
 * electron-builder ne signe pas : sur un Mac à puce Apple, une appli non signée
 * est refusée comme « endommagée ». La signature ad hoc la rend valide.
 * Elle ne remplace pas une signature Apple : Gatekeeper demande toujours
 * « Ouvrir quand même » (Réglages Système → Confidentialité et sécurité),
 * une fois par nouvelle version.
 */
const { execFileSync } = require("node:child_process");
const path = require("node:path");

exports.default = async function signerAdHoc(context) {
  if (context.electronPlatformName !== "darwin") return;
  const appli = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  console.log(`  • signature ad hoc : ${appli}`);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", appli], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appli], { stdio: "inherit" });
};
