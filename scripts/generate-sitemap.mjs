import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";

const SITE = "https://rocyinter.com";
const SUPABASE_URL = (process.env.SUPABASE_URL || "https://ahoxxzmdjxqvvpphxeow.supabase.co").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const PAGE_SIZE = 1000;
const SITEMAP_CHUNK_SIZE = 10000;

if (!SUPABASE_KEY) throw new Error("SUPABASE_PUBLISHABLE_KEY is required.");

function xml(value) {
  return String(value ?? "").replace(/[<>&"']/g, (char) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;"
  })[char]);
}

function validImage(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value) && !/^data:/i.test(value);
}

async function fetchCataloguePage(offset) {
  const url = new URL(SUPABASE_URL + "/rest/v1/rocy_catalogue_public");
  url.searchParams.set("select", "id,created_at,photo,photos");
  url.searchParams.set("order", "id.asc");
  url.searchParams.set("limit", String(PAGE_SIZE));
  url.searchParams.set("offset", String(offset));

  const response = await fetch(url, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: "Bearer " + SUPABASE_KEY,
      Accept: "application/json"
    },
    signal: AbortSignal.timeout(30000)
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error("Supabase catalogue returned HTTP " + response.status + ": " + detail);
  }

  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Supabase catalogue response is not an array.");
  return rows;
}

async function fetchAllPublishedListings() {
  const all = [];
  const seen = new Set();

  for (let offset = 0; offset < 1000000; offset += PAGE_SIZE) {
    const page = await fetchCataloguePage(offset);
    for (const row of page) {
      const id = String(row.id ?? "");
      if (!/^\d+$/.test(id) || seen.has(id)) continue;
      seen.add(id);
      all.push(row);
    }
    if (page.length < PAGE_SIZE) return all;
  }

  throw new Error("Safety stop: catalogue exceeded 1,000,000 rows.");
}

function urlEntry(row) {
  const loc = SITE + "/article.html?id=" + encodeURIComponent(String(row.id));
  const lastmodDate = row.created_at ? new Date(row.created_at) : null;
  const lastmod = lastmodDate && Number.isFinite(lastmodDate.getTime())
    ? "<lastmod>" + lastmodDate.toISOString() + "</lastmod>" : "";
  const candidates = Array.isArray(row.photos) ? row.photos : [];
  const image = candidates.find(validImage) || (validImage(row.photo) ? row.photo : "");
  const imageTag = image
    ? "<image:image><image:loc>" + xml(image) + "</image:loc></image:image>"
    : "";
  return "<url><loc>" + xml(loc) + "</loc>" + lastmod + imageTag + "</url>";
}

function urlset(entries) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
    entries.join("\n") + "\n</urlset>\n";
}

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
  await writeFile(name, urlset(part.map(urlEntry)), "utf8");
  shardNames.push(name);
}

const existing = await readdir(".");
for (const name of existing) {
  if (/^sitemap-annonces-\d{4}\.xml$/.test(name) && !shardNames.includes(name)) {
    await unlink(name);
  }
}

const sitemapFiles = ["sitemap-core.xml", ...shardNames];
const indexEntries = sitemapFiles.map((name) =>
  "<sitemap><loc>" + xml(SITE + "/" + name) + "</loc></sitemap>"
);
const indexXml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  indexEntries.join("\n") + "\n</sitemapindex>\n";

await writeFile("sitemap.xml", indexXml, "utf8");
console.log("Sitemap refreshed: " + catalogue.length + " published listings across " + shardNames.length + " listing sitemap(s).");
