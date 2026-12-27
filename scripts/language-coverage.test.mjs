import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const pages = [
  "index.html", "conditions.html", "connexion.html", "inscription.html",
  "admin.html", "acheteur.html", "apropos.html", "article.html", "commande.html", "commandes-vendeur.html",
  "centre_admin.html", "collaborateurs.html", "comptes.html", "contact.html",
  "finances.html", "gestion-annonces.html", "historique.html", "historique-ventes-vendeur.html", "kyc.html", "litiges.html",
  "messages.html", "mes-avis.html", "mes-produits-vendeur.html", "migration_photos.html", "notifications.html",
  "profil.html", "publier.html", "releves-vendeur.html", "stories.html", "vendeur.html"
];

test("every web page uses the refreshed shared language engine", async () => {
  for (const page of pages) {
    const html = await readFile(new URL("../" + page, import.meta.url), "utf8");
    assert.match(
      html,
      /<script\b[^>]*src=["']rocy_devise\.js\?v=\d+["']/i,
      page + " must load a versioned rocy_devise.js"
    );
  }
});

test("the FedaPay return bridge remains independent of the shared UI engine", async () => {
  const html = await readFile(new URL("../fedapay-retour.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /rocy_devise\.js/i);
});
