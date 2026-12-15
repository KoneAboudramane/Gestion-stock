// Images importées dans le code (Vite renvoie leur adresse) — ex. le logo Nafa Boutik.
declare module "*.svg" {
  const adresse: string;
  export default adresse;
}
declare module "*.png" {
  const adresse: string;
  export default adresse;
}
