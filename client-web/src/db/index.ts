import { openDB, type IDBPDatabase } from "idb";

import { REGISTRE_CLIENT } from "./registre";
import { GestionStockDB, NOM_BASE, VERSION_BASE } from "./schema";
import { INDEX_SEQ_RESEAU, INDEX_SYNCHRO_RESEAU, installerSuiviReseau } from "./suiviReseau";

let promesseBase: Promise<IDBPDatabase<GestionStockDB>> | null = null;

/** Ouvre (ou crée) la base IndexedDB locale. Un seul appel réel — les suivants réutilisent la même promesse. */
export function ouvrirBaseDeDonnees(): Promise<IDBPDatabase<GestionStockDB>> {
  if (!promesseBase) {
    installerSuiviReseau();
    promesseBase = openDB<GestionStockDB>(NOM_BASE, VERSION_BASE, {
      upgrade(db, oldVersion, _nouvelleVersion, transaction) {
        // v1 : périmètre Caisse (voir plan PWA Caisse hors-ligne).
        if (oldVersion < 1) {
          const boutiques = db.createObjectStore("boutiques", { keyPath: "id" });
          boutiques.createIndex("synchronise", "synchronise");

          const produits = db.createObjectStore("produits", { keyPath: "id" });
          produits.createIndex("boutique_id", "boutique_id");
          produits.createIndex("synchronise", "synchronise");

          const variantes = db.createObjectStore("variantes", { keyPath: "id" });
          variantes.createIndex("produit_id", "produit_id");
          variantes.createIndex("synchronise", "synchronise");

          const depots = db.createObjectStore("depots", { keyPath: "id" });
          depots.createIndex("boutique_id", "boutique_id");
          depots.createIndex("synchronise", "synchronise");

          const clients = db.createObjectStore("clients", { keyPath: "id" });
          clients.createIndex("boutique_id", "boutique_id");
          clients.createIndex("synchronise", "synchronise");

          const ventes = db.createObjectStore("ventes", { keyPath: "id" });
          ventes.createIndex("boutique_id", "boutique_id");
          ventes.createIndex("synchronise", "synchronise");

          const lignesVente = db.createObjectStore("lignes_vente", { keyPath: "id" });
          lignesVente.createIndex("vente_id", "vente_id");
          lignesVente.createIndex("synchronise", "synchronise");

          const paiements = db.createObjectStore("paiements", { keyPath: "id" });
          paiements.createIndex("vente_id", "vente_id");
          paiements.createIndex("synchronise", "synchronise");

          const credits = db.createObjectStore("credits", { keyPath: "id" });
          credits.createIndex("client_id", "client_id");
          credits.createIndex("synchronise", "synchronise");

          const mouvementsStock = db.createObjectStore("mouvements_stock", { keyPath: "id" });
          mouvementsStock.createIndex("variante_depot", ["variante_id", "depot_id"]);
          mouvementsStock.createIndex("synchronise", "synchronise");

          const stocks = db.createObjectStore("stocks", { keyPath: "id" });
          stocks.createIndex("variante_depot", ["variante_id", "depot_id"]);
        }

        // v2 : extension à toute l'application (voir plan "Étendre le hors-ligne
        // à toute l'application"). Additif uniquement — les stores v1 ne bougent pas.
        if (oldVersion < 2) {
          const categories = db.createObjectStore("categories", { keyPath: "id" });
          categories.createIndex("boutique_id", "boutique_id");
          categories.createIndex("synchronise", "synchronise");

          const unites = db.createObjectStore("unites", { keyPath: "id" });
          unites.createIndex("boutique_id", "boutique_id");
          unites.createIndex("synchronise", "synchronise");

          const attributs = db.createObjectStore("attributs", { keyPath: "id" });
          attributs.createIndex("boutique_id", "boutique_id");
          attributs.createIndex("synchronise", "synchronise");

          const valeursAttribut = db.createObjectStore("valeurs_attribut", { keyPath: "id" });
          valeursAttribut.createIndex("attribut_id", "attribut_id");
          valeursAttribut.createIndex("synchronise", "synchronise");

          const varianteValeurs = db.createObjectStore("variante_valeurs", { keyPath: "id" });
          varianteValeurs.createIndex("variante_id", "variante_id");
          varianteValeurs.createIndex("synchronise", "synchronise");

          const fournisseurs = db.createObjectStore("fournisseurs", { keyPath: "id" });
          fournisseurs.createIndex("boutique_id", "boutique_id");
          fournisseurs.createIndex("synchronise", "synchronise");

          db.createObjectStore("boutique_logo", { keyPath: "boutique_id" });

          const commandesAchat = db.createObjectStore("commandes_achat", { keyPath: "id" });
          commandesAchat.createIndex("boutique_id", "boutique_id");
          commandesAchat.createIndex("synchronise", "synchronise");

          const lignesAchat = db.createObjectStore("lignes_achat", { keyPath: "id" });
          lignesAchat.createIndex("commande_id", "commande_id");
          lignesAchat.createIndex("synchronise", "synchronise");

          const receptions = db.createObjectStore("receptions", { keyPath: "id" });
          receptions.createIndex("commande_id", "commande_id");
          receptions.createIndex("synchronise", "synchronise");

          const paiementsCredit = db.createObjectStore("paiements_credit", { keyPath: "id" });
          paiementsCredit.createIndex("credit_id", "credit_id");
          paiementsCredit.createIndex("synchronise", "synchronise");

          const dettesFournisseur = db.createObjectStore("dettes_fournisseur", { keyPath: "id" });
          dettesFournisseur.createIndex("fournisseur_id", "fournisseur_id");
          dettesFournisseur.createIndex("synchronise", "synchronise");

          const transfertsStock = db.createObjectStore("transferts_stock", { keyPath: "id" });
          transfertsStock.createIndex("variante_id", "variante_id");
          transfertsStock.createIndex("synchronise", "synchronise");

          const inventaires = db.createObjectStore("inventaires", { keyPath: "id" });
          inventaires.createIndex("boutique_id", "boutique_id");
          inventaires.createIndex("synchronise", "synchronise");

          const lignesInventaire = db.createObjectStore("lignes_inventaire", { keyPath: "id" });
          lignesInventaire.createIndex("inventaire_id", "inventaire_id");
          lignesInventaire.createIndex("synchronise", "synchronise");

          const parametres = db.createObjectStore("parametres", { keyPath: "id" });
          parametres.createIndex("boutique_id", "boutique_id");
          parametres.createIndex("synchronise", "synchronise");

          const transactionsMobileMoney = db.createObjectStore("transactions_mobile_money", { keyPath: "id" });
          transactionsMobileMoney.createIndex("paiement_id", "paiement_id");
          transactionsMobileMoney.createIndex("synchronise", "synchronise");

          const notifications = db.createObjectStore("notifications", { keyPath: "id" });
          notifications.createIndex("boutique_id", "boutique_id");
          notifications.createIndex("synchronise", "synchronise");

          const messages = db.createObjectStore("messages", { keyPath: "id" });
          messages.createIndex("boutique_id", "boutique_id");
          messages.createIndex("synchronise", "synchronise");
        }

        // v3 : Trésorerie (suivi de caisse, dépenses) — additif uniquement.
        if (oldVersion < 3) {
          const paiementsDetteFournisseur = db.createObjectStore("paiements_dette_fournisseur", { keyPath: "id" });
          paiementsDetteFournisseur.createIndex("dette_id", "dette_id");
          paiementsDetteFournisseur.createIndex("synchronise", "synchronise");

          const depenses = db.createObjectStore("depenses", { keyPath: "id" });
          depenses.createIndex("depot_id", "depot_id");
          depenses.createIndex("synchronise", "synchronise");

          const transfertsCaisse = db.createObjectStore("transferts_caisse", { keyPath: "id" });
          transfertsCaisse.createIndex("depot_id", "depot_id");
          transfertsCaisse.createIndex("synchronise", "synchronise");

          const cloturesCaisse = db.createObjectStore("clotures_caisse", { keyPath: "id" });
          cloturesCaisse.createIndex("depot_id", "depot_id");
          cloturesCaisse.createIndex("synchronise", "synchronise");

          const mouvementsCaisse = db.createObjectStore("mouvements_caisse", { keyPath: "id" });
          mouvementsCaisse.createIndex("depot_id", "depot_id");
          mouvementsCaisse.createIndex("synchronise", "synchronise");
        }

        // v4 : pertes de stock (sorties sans vente) — additif uniquement.
        if (oldVersion < 4) {
          const pertesStock = db.createObjectStore("pertes_stock", { keyPath: "id" });
          pertesStock.createIndex("depot_id", "depot_id");
          pertesStock.createIndex("synchronise", "synchronise");
        }

        // v5 : déstockages (prix réduit en caisse) — additif uniquement.
        if (oldVersion < 5) {
          const destockages = db.createObjectStore("destockages", { keyPath: "id" });
          destockages.createIndex("variante_id", "variante_id");
          destockages.createIndex("synchronise", "synchronise");
        }

        // v6 : opérations de déstockage (plusieurs articles sous un même nom).
        if (oldVersion < 6) {
          const operations = db.createObjectStore("operations_destockage", { keyPath: "id" });
          operations.createIndex("boutique_id", "boutique_id");
          operations.createIndex("synchronise", "synchronise");
          transaction.objectStore("destockages").createIndex("operation_id", "operation_id");
        }

        // v7 : relevés quotidiens des produits dormants (historique de l'argent qui dort).
        if (oldVersion < 7) {
          const releves = db.createObjectStore("releves_dormants", { keyPath: "id" });
          releves.createIndex("boutique_id", "boutique_id");
          releves.createIndex("synchronise", "synchronise");
        }

        // v8 : retours fournisseur (marchandise renvoyée après réception).
        if (oldVersion < 8) {
          const retours = db.createObjectStore("retours_fournisseur", { keyPath: "id" });
          retours.createIndex("reception_id", "reception_id");
          retours.createIndex("commande_id", "commande_id");
          retours.createIndex("synchronise", "synchronise");
          const lignesRetour = db.createObjectStore("lignes_retour_fournisseur", { keyPath: "id" });
          lignesRetour.createIndex("retour_id", "retour_id");
          lignesRetour.createIndex("synchronise", "synchronise");
        }

        // v9 : suivi des étapes des commandes d'achat.
        if (oldVersion < 9) {
          const evenements = db.createObjectStore("evenements_commande", { keyPath: "id" });
          evenements.createIndex("commande_id", "commande_id");
          evenements.createIndex("synchronise", "synchronise");
        }

        // v10 : échéanciers de remboursement des dettes fournisseur.
        if (oldVersion < 10) {
          const echeances = db.createObjectStore("echeances_dette", { keyPath: "id" });
          echeances.createIndex("dette_id", "dette_id");
          echeances.createIndex("synchronise", "synchronise");
        }

        // v11 : échéanciers des crédits clients.
        if (oldVersion < 11) {
          const echeancesCredit = db.createObjectStore("echeances_credit", { keyPath: "id" });
          echeancesCredit.createIndex("credit_id", "credit_id");
          echeancesCredit.createIndex("synchronise", "synchronise");
        }

        // v12 : détailler / regrouper (carton ↔ paquets).
        if (oldVersion < 12) {
          const detaillages = db.createObjectStore("detaillages", { keyPath: "id" });
          detaillages.createIndex("depot_id", "depot_id");
          detaillages.createIndex("synchronise", "synchronise");
        }

        // v13 : comptes client (porte-monnaie) et fournisseur (avances, avoirs).
        if (oldVersion < 13) {
          const comptesClient = db.createObjectStore("mouvements_compte_client", { keyPath: "id" });
          comptesClient.createIndex("client_id", "client_id");
          comptesClient.createIndex("synchronise", "synchronise");
          const comptesFournisseur = db.createObjectStore("mouvements_compte_fournisseur", { keyPath: "id" });
          comptesFournisseur.createIndex("fournisseur_id", "fournisseur_id");
          comptesFournisseur.createIndex("synchronise", "synchronise");
        }

        // v14 : commandes clients (avant livraison).
        if (oldVersion < 14) {
          const commandes = db.createObjectStore("commandes_client", { keyPath: "id" });
          commandes.createIndex("boutique_id", "boutique_id");
          commandes.createIndex("synchronise", "synchronise");
          const lignes = db.createObjectStore("lignes_commande_client", { keyPath: "id" });
          lignes.createIndex("commande_id", "commande_id");
          lignes.createIndex("synchronise", "synchronise");
        }

        // v15 : recettes des articles fabriqués.
        if (oldVersion < 15) {
          const recettes = db.createObjectStore("lignes_recette", { keyPath: "id" });
          recettes.createIndex("variante_id", "variante_id");
          recettes.createIndex("synchronise", "synchronise");
        }

        // v16 : réseau de la boutique (docs/plan_mobile_complet.md §4.2) — ce qui
        // reste à envoyer au poste principal, et le numéro d'écriture que sert
        // un poste principal. Les lignes existantes n'ont pas ces champs : elles
        // sont marquées « à envoyer » au branchement (services/reseau.ts).
        if (oldVersion < 16) {
          for (const entree of REGISTRE_CLIENT) {
            const magasin = transaction.objectStore(entree.store as never) as unknown as IDBObjectStore;
            if (!magasin.indexNames.contains(INDEX_SYNCHRO_RESEAU)) magasin.createIndex(INDEX_SYNCHRO_RESEAU, INDEX_SYNCHRO_RESEAU);
            if (!magasin.indexNames.contains(INDEX_SEQ_RESEAU)) magasin.createIndex(INDEX_SEQ_RESEAU, INDEX_SEQ_RESEAU);
          }
        }

        // v17 : génération des données et réinitialisation à transmettre (services/reinitialisation.ts).
        if (oldVersion < 17) {
          db.createObjectStore("reinitialisation_boutique", { keyPath: "boutique_id" });
        }
      },
    });
  }
  return promesseBase;
}
