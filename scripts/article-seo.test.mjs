import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("an unresolved announcement starts as noindex and is indexed only after loading", async () => {
  const html = await readFile(new URL("../article.html", import.meta.url), "utf8");
  assert.match(html, /<meta name="robots" content="noindex,follow">/);
  assert.match(html, /definirMetaSeo\("name","robots","index,follow,max-image-preview:large"\)/);
});

test("the production Worker reads article HTML from main and keeps preview separate", async () => {
  const config = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(config, /GITHUB_PAGES_HTML_URL = "https:\/\/raw\.githubusercontent\.com\/rocyinter\/rocyinter\.github\.io\/main\/article\.html"/);
  assert.match(config, /Configuration du Worker de PRODUCTION/);
  assert.match(config, /Worker séparé/);
});

test("dynamic catalogue and product error messages are excluded from search snippets", async () => {
  const homepage = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const article = await readFile(new URL("../article.html", import.meta.url), "utf8");

  assert.match(homepage, /id="statut" data-nosnippet/);
  assert.match(homepage, /id="zoneRetry" data-nosnippet/);
  assert.match(article, /id="erreurProduit" class="erreur" data-nosnippet/);
  assert.doesNotMatch(homepage, /<meta name="robots" content="noindex/);
});
