const SITE_ORIGIN = "https://rocyinter.com";
const DEFAULT_ORIGIN_HTML_URL = "https://raw.githubusercontent.com/rocyinter/rocyinter.github.io/main/article.html";
const LOGO_URL = SITE_ORIGIN + "/Logo%20e-commerce%20Rocyinter%20dynamique.png";

// Administrative HTML routes must not be indexed or followed by search engines.
const ADMIN_NOINDEX_PATHS = new Set([
  "/admin.html",
  "/centre_admin.html",
  "/finances.html",
  "/litiges.html",
  "/comptes.html",
  "/collaborateurs.html",
  "/gestion-annonces.html",
  "/kyc.html",
  "/migration_photos.html"
]);
const CATALOGUE_COLUMNS = [
  "id", "nom", "prix", "description", "ville", "photo", "photos",
  "categorie", "nom_vendeur", "nom_entreprise", "type_vendeur"
].join(",");

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function plainText(value, limit = 320) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

export function slugify(value) {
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

function productImage(product) {
  const photos = Array.isArray(product.photos) ? product.photos : [];
  const candidates = [...photos, product.photo];
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" || url.protocol === "http:") return url.href;
    } catch (_) {}
  }
  return LOGO_URL;
}

function canonicalFor(product, siteOrigin = SITE_ORIGIN) {
  return siteOrigin + "/annonce/" + encodeURIComponent(String(product.id)) +
    "/" + slugify(product.nom);
}

async function fetchProduct(id, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Catalogue configuration is incomplete.");
  }

  const base = String(env.SUPABASE_URL).replace(/\/+$/, "");
  const url = new URL(base + "/rest/v1/rocy_catalogue_public");
  url.searchParams.set("select", CATALOGUE_COLUMNS);
  url.searchParams.set("id", "eq." + id);
  url.searchParams.set("limit", "1");

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      Authorization: "Bearer " + env.SUPABASE_PUBLISHABLE_KEY,
      Accept: "application/json"
    }
  });

  if (!response.ok) throw new Error("Public catalogue request failed.");
  const rows = await response.json();
  return Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
}


function replaceElementText(html, id, value) {
  const marker = 'id="' + id + '"';
  const singleMarker = "id='" + id + "'";
  let position = html.indexOf(marker);
  if (position < 0) position = html.indexOf(singleMarker);
  if (position < 0) return html;
  const openingStart = html.lastIndexOf("<", position);
  const openingEnd = html.indexOf(">", position);
  if (openingStart < 0 || openingEnd < 0) return html;
  const opening = html.slice(openingStart + 1, openingEnd);
  let tagName = "";
  for (const character of opening) {
    if (character === " " || character === "\t" || character === "\r" || character === "\n" || character === "/") break;
    tagName += character;
  }
  if (!tagName) return html;
  const closing = "</" + tagName + ">";
  const closingStart = html.indexOf(closing, openingEnd + 1);
  if (closingStart < 0) return html;
  return html.slice(0, openingEnd + 1) + escapeHtml(value) + html.slice(closingStart);
}

function setTagAttribute(tag, name, value) {
  const marker = name + "=";
  const position = tag.indexOf(marker);
  const safeValue = escapeHtml(value);
  if (position < 0) {
    const end = tag.lastIndexOf(">");
    return tag.slice(0, end) + " " + name + '="' + safeValue + '"' + tag.slice(end);
  }
  const valueStart = position + marker.length;
  const quote = tag.charAt(valueStart);
  if (quote !== '"' && quote !== "'") return tag;
  const valueEnd = tag.indexOf(quote, valueStart + 1);
  if (valueEnd < 0) return tag;
  return tag.slice(0, position) + marker + '"' + safeValue + '"' + tag.slice(valueEnd + 1);
}

function setImageAttributes(html, id, attributes) {
  const marker = 'id="' + id + '"';
  const singleMarker = "id='" + id + "'";
  let position = html.indexOf(marker);
  if (position < 0) position = html.indexOf(singleMarker);
  if (position < 0) return html;
  const openingStart = html.lastIndexOf("<", position);
  const openingEnd = html.indexOf(">", position);
  if (openingStart < 0 || openingEnd < 0) return html;
  let tag = html.slice(openingStart, openingEnd + 1);
  if (tag.slice(0, 4).toLowerCase() !== "<img") return html;
  for (const [name, value] of Object.entries(attributes)) {
    tag = setTagAttribute(tag, name, value);
  }
  return html.slice(0, openingStart) + tag + html.slice(openingEnd + 1);
}

function injectProductContent(html, product, image) {
  const title = plainText(product.nom, 160) || "Annonce ROCYINTER";
  const description = plainText(product.description, 5000);
  const seller = plainText(
    product.type_vendeur === "entreprise" && product.nom_entreprise
      ? product.nom_entreprise
      : product.nom_vendeur,
    160
  ) || "Vendeur";
  const city = plainText(product.ville, 120);
  const amount = Number(product.prix);
  let price = "";
  if (Number.isFinite(amount) && amount >= 0) {
    try {
      price = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(amount) + " F CFA";
    } catch (_) {
      price = String(amount) + " F CFA";
    }
  }

  let output = html;
  output = replaceElementText(output, "nomProduit", title);
  output = replaceElementText(output, "prixProduit", price);
  output = replaceElementText(output, "villeProduit", city);
  output = replaceElementText(output, "descProduit", description);
  output = replaceElementText(output, "nomVendeur", seller);
  output = replaceElementText(output, "infoVendeur", city);
  output = setImageAttributes(output, "photoProduit", { src: image, alt: "Photo de " + title });
  return output;
}

function removeMeta(html, attribute, name) {
  const safeName = name.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    "<meta\\b(?=[^>]*\\b" + attribute + "\\s*=\\s*(?:\"" +
    safeName + "\"|'" + safeName + "'))[^>]*>",
    "gi"
  );
  return html.replace(pattern, "");
}

function injectSeo(html, product, canonical) {
  const title = plainText(product.nom, 100) || "Annonce ROCYINTER";
  const description = plainText(product.description, 320) ||
    "Découvrez " + title +
    " sur ROCYINTER, la marketplace internationale pour acheter et vendre en toute confiance.";
  const shortDescription = description.length > 160
    ? description.slice(0, 157).replace(/\s+\S*$/, "") + "…"
    : description;
  const image = productImage(product);
  const category = plainText(product.categorie, 100);
  const isService = /service|prestation/i.test(
    category + " " + title + " " + shortDescription
  );
  const sellerName = plainText(
    product.type_vendeur === "entreprise" && product.nom_entreprise
      ? product.nom_entreprise
      : product.nom_vendeur,
    120
  );

  const entity = {
    "@type": isService ? "Service" : "Product",
    "@id": canonical + "#annonce",
    name: title,
    description: shortDescription,
    url: canonical,
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical }
  };
  if (category) entity.category = category;
  if (image !== LOGO_URL) entity.image = image;
  if (!isService) entity.sku = String(product.id);

  const price = Number(product.prix);
  if (Number.isFinite(price) && price >= 0) {
    entity.offers = {
      "@type": "Offer",
      url: canonical,
      priceCurrency: "XOF",
      price: String(price)
    };
    if (sellerName) {
      entity.offers.seller = {
        "@type": product.type_vendeur === "entreprise" ? "Organization" : "Person",
        name: sellerName
      };
    }
  }

  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      entity,
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Accueil", item: SITE_ORIGIN + "/" },
          { "@type": "ListItem", position: 2, name: title, item: canonical }
        ]
      }
    ]
  };
  const jsonLd = JSON.stringify(graph).replace(/</g, "\\u003c");

  let output = html;
  const tags = [
    ["name", "description"],
    ["name", "robots"],
    ["property", "og:type"],
    ["property", "og:site_name"],
    ["property", "og:title"],
    ["property", "og:description"],
    ["property", "og:url"],
    ["property", "og:locale"],
    ["property", "og:image"],
    ["property", "og:image:alt"],
    ["name", "twitter:card"],
    ["name", "twitter:title"],
    ["name", "twitter:description"],
    ["name", "twitter:image"]
  ];
  for (const [attribute, name] of tags) output = removeMeta(output, attribute, name);
  output = output.replace(/<link\b(?=[^>]*\brel\s*=\s*(?:"canonical"|'canonical'))[^>]*>/gi, "");
  output = output.replace(/<script\b(?=[^>]*\bid\s*=\s*(?:"rocyEdgeProductSchema"|'rocyEdgeProductSchema'))[^>]*>[\s\S]*?<\/script>/gi, "");

  const block = [
    "<title>" + escapeHtml(title.slice(0, 65) + " | ROCYINTER") + "</title>",
    '<meta name="description" content="' + escapeHtml(shortDescription) + '">',
    '<meta name="robots" content="index,follow,max-image-preview:large">',
    '<link rel="canonical" href="' + escapeHtml(canonical) + '">',
    '<meta property="og:type" content="product">',
    '<meta property="og:site_name" content="ROCYINTER">',
    '<meta property="og:title" content="' + escapeHtml(title + " | ROCYINTER") + '">',
    '<meta property="og:description" content="' + escapeHtml(shortDescription) + '">',
    '<meta property="og:url" content="' + escapeHtml(canonical) + '">',
    '<meta property="og:locale" content="fr_BJ">',
    '<meta property="og:image" content="' + escapeHtml(image) + '">',
    '<meta property="og:image:alt" content="' + escapeHtml(title) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + escapeHtml(title + " | ROCYINTER") + '">',
    '<meta name="twitter:description" content="' + escapeHtml(shortDescription) + '">',
    '<meta name="twitter:image" content="' + escapeHtml(image) + '">',
    '<script type="application/ld+json" id="rocyEdgeProductSchema">' + jsonLd + "</script>"
  ].join("\n");

  if (!/<head\b[^>]*>/i.test(output) || !/<\/head>/i.test(output)) {
    throw new Error("The origin response is not a complete HTML document.");
  }
  if (!/<base\b/i.test(output)) {
    output = output.replace(/(<head\b[^>]*>)/i, '$1\n<base href="' + SITE_ORIGIN + '/">');
  }
  output = output.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, "");
  output = output.replace(/<\/head>/i, block + "\n</head>");
  output = injectProductContent(output, product, image);
  return output;
}

function noIndexResponse(message, status) {
  return new Response(message, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, follow"
    }
  });
}

async function renderArticle(request, id, env) {
  let product;
  try {
    product = await fetchProduct(id, env);
  } catch (_) {
    return noIndexResponse("La fiche est momentanément indisponible.", 503);
  }
  if (!product) return noIndexResponse("Annonce introuvable ou indisponible.", 404);

  const canonical = canonicalFor(product);
  const requested = new URL(request.url);
  if (requested.pathname !== new URL(canonical).pathname) {
    return Response.redirect(canonical, 301);
  }

  const originHtmlUrl = env.GITHUB_PAGES_HTML_URL || DEFAULT_ORIGIN_HTML_URL;
  let originUrl;
  try {
    originUrl = new URL(originHtmlUrl);
    if (originUrl.protocol !== "https:" || originUrl.hostname !== "raw.githubusercontent.com") {
      throw new Error("Invalid GitHub Pages source URL.");
    }
  } catch (_) {
    return noIndexResponse("La source de la fiche est mal configurée.", 503);
  }

  let originResponse;
  try {
    originResponse = await fetch(new Request(originUrl.toString(), {
      method: "GET",
      redirect: "manual",
      headers: { Accept: "text/html" }
    }));
  } catch (_) {
    return noIndexResponse("Le service est momentanément indisponible.", 503);
  }

  if (!originResponse.ok) {
    return noIndexResponse("La fiche est momentanément indisponible.", 502);
  }

  let html;
  try {
    html = injectSeo(await originResponse.text(), product, canonical);
  } catch (_) {
    return noIndexResponse("La fiche est momentanément indisponible.", 502);
  }

  const headers = new Headers(originResponse.headers);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
  headers.set("x-robots-tag", "index, follow, max-image-preview:large");
  headers.delete("content-length");
  headers.delete("content-encoding");
  // raw.githubusercontent.com serves source-file CSP headers that are unsafe for the rendered site.
  // Do not propagate those policies: they block the page's images and scripts on the Worker origin.
  headers.delete("content-security-policy");
  headers.delete("content-security-policy-report-only");
  headers.delete("etag");
  headers.delete("last-modified");

  return new Response(html, { status: 200, headers });
}

export async function handleRequest(request, env) {
  const url = new URL(request.url);
  if (request.method !== "GET") return fetch(request);

  if (url.pathname === "/article.html" && url.searchParams.has("id")) {
    const id = url.searchParams.get("id") || "";
    if (!/^\d{1,18}$/.test(id)) return noIndexResponse("Identifiant invalide.", 404);
    let product;
    try {
      product = await fetchProduct(id, env);
    } catch (_) {
      return noIndexResponse("La fiche est momentanément indisponible.", 503);
    }
    if (!product) return noIndexResponse("Annonce introuvable ou indisponible.", 404);
    return Response.redirect(canonicalFor(product), 301);
  }

  if (url.pathname.startsWith("/annonce/")) {
    const match = url.pathname.match(/^\/annonce\/(\d{1,18})(?:\/[^/]+)?\/?$/);
    if (!match) return noIndexResponse("Adresse d'annonce invalide.", 404);
    return renderArticle(request, match[1], env);
  }

  const adminPath = url.pathname.replace(/\/+$/, "") || "/";
  if (ADMIN_NOINDEX_PATHS.has(adminPath)) {
    const originResponse = await fetch(request);
    const headers = new Headers(originResponse.headers);
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(originResponse.body, {
      status: originResponse.status,
      statusText: originResponse.statusText,
      headers
    });
  }

  return fetch(request);
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  }
};
