import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SITE = "https://rocyinter.com";
const SUPABASE_URL = (process.env.SUPABASE_URL || "https://ahoxxzmdjxqvvpphxeow.supabase.co").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const PAGE_SIZE = 1000;
const SITEMAP_CHUNK_SIZE = 10000;
// Les URL /annonce/* ne sont publiées qu'après activation réelle des routes
// Cloudflare de production. Par défaut, conserver les URL article.html?id=...
const SEO_ROUTES_ACTIVE = process.env.ROCY_SEO_ROUTES_ACTIVE === "true";

if (!SUPABASE_KEY) throw new Error("SUPABASE_PUBLISHABLE_KEY is required.");

function xml(value) {
  return String(value ?? "").replace(/[<>&"']/g, (char) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;"
  })[char]);
}

function validImage(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value) && !/^data:/i.test(value);
}

async function fetchCataloguePage(afterId) {
  const url = new URL(SUPABASE_URL + "/rest/v1/rocy_catalogue_public");
  url.searchParams.set("select", "id,nom,photo,photos");
  url.searchParams.set("order", "id.asc");
  url.searchParams.set("limit", String(PAGE_SIZE));
  if (afterId !== null) url.searchParams.set("id", "gt." + afterId);

  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: "Bearer " + SUPABASE_KEY,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(30000)
      });

      if (response.ok) {
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error("Supabase catalogue response is not an array.");
        return rows;
      }

      const detail = (await response.text()).slice(0, 500);
      lastError = new Error("Supabase catalogue returned HTTP " + response.status + ": " + detail);
      if (response.status !== 408 && response.status !== 429 && response.status < 500) {
        throw lastError;
      }
    } catch (error) {
      lastError = error;
      if (attempt === 3) throw error;
      if (error && /^Supabase catalogue returned HTTP 4(?!08|29)/.test(error.message || "")) {
        throw error;
      }
    }

    if (attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }

  throw lastError || new Error("Unable to fetch the public catalogue.");
}

async function fetchAllPublishedListings() {
  const all = [];
  const seen = new Set();
  let afterId = null;

  for (let pageNumber = 0; pageNumber < 1001; pageNumber++) {
    const page = await fetchCataloguePage(afterId);
    if (!page.length) return all;

    for (const row of page) {
      const id = String(row.id ?? "");
      if (!/^\d+$/.test(id) || seen.has(id)) continue;
      seen.add(id);
      all.push(row);
    }

    const nextId = String(page[page.length - 1].id ?? "");
    if (!/^\d+$/.test(nextId) || nextId === afterId) {
      throw new Error("Catalogue pagination stopped because the ID cursor did not advance.");
    }
    afterId = nextId;
    if (page.length < PAGE_SIZE) return all;
  }

  throw new Error("Safety stop: catalogue exceeded 1,000,000 published rows.");
}

function slugify(value) {
  const slug = String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug || "annonce";
}

export function urlEntry(row, routesActive = SEO_ROUTES_ACTIVE) {
  const legacyLoc = SITE + "/article.html?id=" + encodeURIComponent(String(row.id));
  const seoLoc = SITE + "/annonce/" + encodeURIComponent(String(row.id)) + "/" + slugify(row.nom);
  const loc = routesActive ? seoLoc : legacyLoc;
  const candidates = Array.isArray(row.photos) ? row.photos : [];
  const image = candidates.find(validImage) || (validImage(row.photo) ? row.photo : "");
  const imageTag = image
    ? "<image:image><image:loc>" + xml(image) + "</image:loc></image:image>"
    : "";
  return "<url><loc>" + xml(loc) + "</loc>" + imageTag + "</url>";
}

function urlset(entries) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
    entries.join("\n") + "\n</urlset>\n";
}

async function main() {
  const catalogue = await fetchAllPublishedListings();
  await mkdir(".", { recursive: true });

  const coreEntries = [
    SITE + "/",
    SITE + "/conditions.html",
    SITE + "/contact.html",
    SITE + "/apropos.html"
  ].map((loc) => "<url><loc>" + xml(loc) + "</loc></url>");

  await writeFile("sitemap-core.xml", urlset(coreEntries), "utf8");

  const shardNames = [];
  for (let start = 0; start < catalogue.length; start += SITEMAP_CHUNK_SIZE) {
    const part = catalogue.slice(start, start + SITEMAP_CHUNK_SIZE);
    const name = "sitemap-annonces-" + String(shardNames.length + 1).padStart(4, "0") + ".xml";
    await writeFile(name, urlset(part.map((row) => urlEntry(row))), "utf8");
    shardNames.push(name);
  }

  const existing = await readdir(".");
  for (const name of existing) {
    if (/^sitemap-annonces-\\d{4}\\.xml$/.test(name) && !shardNames.includes(name)) {
      await unlink(name);
    }
  }

  const sitemapFiles = ["sitemap-core.xml", ...shardNames];
  const indexEntries = sitemapFiles.map((name) =>
    "<sitemap><loc>" + xml(SITE + "/" + name) + "</loc></sitemap>"
  );
  const indexXml = '<?xml version="1.0" encoding="UTF-8"?>\\n' +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\\n' +
    indexEntries.join("\\n") + "\\n</sitemapindex>\\n";

  await writeFile("sitemap.xml", indexXml, "utf8");
  console.log("Sitemap refreshed: " + catalogue.length + " published listings across " + shardNames.length + " listing sitemap(s).");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
