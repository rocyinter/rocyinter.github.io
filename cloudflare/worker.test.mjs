import test from "node:test";
import assert from "node:assert/strict";
import worker, { handleRequest, slugify } from "./worker.mjs";

const env = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  GITHUB_PAGES_HTML_URL: "https://raw.githubusercontent.com/rocyinter/rocyinter.github.io/main/article.html"
};
const product = {
  id: 42,
  nom: "Chaussures en cuir véritable",
  prix: 12500,
  description: "Chaussures élégantes pour tous les jours.",
  ville: "Cotonou",
  photo: "https://images.example.test/shoe.jpg",
  photos: [],
  categorie: "Mode",
  nom_vendeur: "Vendeur ROCYINTER",
  nom_entreprise: null,
  type_vendeur: "particulier"
};
const originHtml = '<!doctype html><html lang="fr"><head><title>Annonce générique</title><meta name="description" content="Ancienne description"><meta property="og:title" content="Ancien titre"></head><body><h1 id="nomProduit">Chargement du produit...</h1><span id="prixProduit" data-prix="0"></span><span id="villeProduit"></span><b id="nomVendeur">Vendeur</b><span id="infoVendeur"></span><p id="descProduit"></p><img id="photoProduit" src="" alt="Photo du produit"><script src="rocy_devise.js"></script></body></html>';

function mockFetch(productData = product) {
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    calls.push(url);
    if (url.hostname === "project.supabase.co") {
      return new Response(JSON.stringify([productData]), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    assert.equal(url.hostname, "raw.githubusercontent.com");
    return new Response(originHtml, {
      status: 200,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "content-security-policy-report-only": "default-src 'none'"
      }
    });
  };
  return calls;
}

test("slugify removes accents and creates a stable URL segment", () => {
  assert.equal(slugify("Chaussures en cuir véritable"), "chaussures-en-cuir-veritable");
  assert.equal(slugify("  "), "annonce");
});

test("legacy article query redirects to the canonical SEO URL", async () => {
  mockFetch();
  const request = new Request("https://rocyinter.com/article.html?id=42");
  const response = await handleRequest(request, env);
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"),
    "https://rocyinter.com/annonce/42/chaussures-en-cuir-veritable");
});

test("SEO route reads HTML from GitHub raw without calling the proxied public domain", async () => {
  const calls = mockFetch();
  const request = new Request(
    "https://rocyinter.com/annonce/42/chaussures-en-cuir-veritable"
  );
  const response = await worker.fetch(request, env);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-security-policy"), null);
  assert.equal(response.headers.get("content-security-policy-report-only"), null);
  assert.ok(calls.some((url) => url.hostname === "raw.githubusercontent.com"));
  assert.ok(calls.every((url) => url.hostname !== "rocyinter.com"));
  assert.match(html, /<base href="https:\/\/rocyinter\.com\/">/);
  assert.match(html, /<title>Chaussures en cuir véritable \| ROCYINTER<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/rocyinter\.com\/annonce\/42\/chaussures-en-cuir-veritable">/);
  assert.match(html, /og:image" content="https:\/\/images\.example\.test\/shoe\.jpg"/);
  assert.match(html, /id="rocyEdgeProductSchema"/);
  assert.match(html, /src="rocy_devise\.js"/);
  assert.doesNotMatch(html, /Ancienne description/);
});


test("server-rendered announcement fields are present and an intentionally blank description stays blank", async () => {
  mockFetch({ ...product, description: "" });
  const response = await worker.fetch(
    new Request("https://rocyinter.com/annonce/42/chaussures-en-cuir-veritable"),
    env
  );
  const html = await response.text();
  const formattedPrice = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(product.prix) + " F CFA";

  assert.equal(response.status, 200);
  assert.ok(html.includes('<h1 id="nomProduit">Chaussures en cuir véritable</h1>'));
  assert.ok(html.includes('<span id="prixProduit" data-prix="0">' + formattedPrice + '</span>'));
  assert.ok(html.includes('<span id="villeProduit">Cotonou</span>'));
  assert.ok(html.includes('<b id="nomVendeur">Vendeur ROCYINTER</b>'));
  assert.ok(html.includes('<span id="infoVendeur">Cotonou</span>'));
  assert.ok(html.includes('<p id="descProduit"></p>'));
  assert.ok(html.includes('src="https://images.example.test/shoe.jpg" alt="Photo de Chaussures en cuir véritable"'));
});

test("origin redirects are not followed", async () => {
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "project.supabase.co") {
      return new Response(JSON.stringify([product]), { status: 200 });
    }
    assert.equal(input.redirect, "manual");
    return new Response(null, { status: 302, headers: { location: "https://rocyinter.com/article.html?id=42" } });
  };
  const response = await handleRequest(
    new Request("https://rocyinter.com/annonce/42/chaussures-en-cuir-veritable"),
    env
  );
  assert.equal(response.status, 502);
});

test("unknown listings return a noindex 404", async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "project.supabase.co") {
      return new Response("[]", { status: 200 });
    }
    throw new Error("Origin must not be called for an unknown listing.");
  };
  const response = await handleRequest(
    new Request("https://rocyinter.com/annonce/999/annonce"),
    env
  );
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("x-robots-tag"), "noindex, follow");
});


test("administrative HTML routes receive noindex/nofollow without affecting public pages", async () => {
  const adminPaths = [
    "/admin.html",
    "/centre_admin.html",
    "/finances.html",
    "/litiges.html",
    "/comptes.html",
    "/collaborateurs.html",
    "/gestion-annonces.html",
    "/kyc.html",
    "/migration_photos.html"
  ];
  globalThis.fetch = async () => new Response("<!doctype html><title>Admin</title>", {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" }
  });

  for (const path of adminPaths) {
    const response = await worker.fetch(
      new Request("https://rocyinter.com" + path + "?check=1"),
      env
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
  }

  const publicResponse = await worker.fetch(
    new Request("https://rocyinter.com/"),
    env
  );
  assert.equal(publicResponse.status, 200);
  assert.equal(publicResponse.headers.get("x-robots-tag"), null);
});
