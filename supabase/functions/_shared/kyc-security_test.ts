import { corsHeadersFor, isAllowedOrigin } from "./kyc-security.ts";

Deno.test("autorise le domaine principal ROCYINTER", () => {
  const req = new Request("https://edge.test", {
    headers: { Origin: "https://rocyinter.com" },
  });
  if (!isAllowedOrigin(req)) throw new Error("Le domaine principal doit être autorisé.");
  if (corsHeadersFor(req)["Access-Control-Allow-Origin"] !== "https://rocyinter.com") {
    throw new Error("L'origine autorisée doit être renvoyée explicitement.");
  }
});

Deno.test("autorise les domaines secondaires déclarés", () => {
  for (const origin of ["https://www.rocyinter.com", "https://rocyinter.github.io"]) {
    const req = new Request("https://edge.test", { headers: { Origin: origin } });
    if (!isAllowedOrigin(req)) throw new Error("Origine ROCYINTER refusée : " + origin);
    if (corsHeadersFor(req)["Access-Control-Allow-Origin"] !== origin) {
      throw new Error("En-tête CORS incorrect pour " + origin);
    }
  }
});

Deno.test("refuse les origines inconnues", () => {
  const req = new Request("https://edge.test", {
    headers: { Origin: "https://site-inconnu.example" },
  });
  if (isAllowedOrigin(req)) throw new Error("Une origine inconnue a été autorisée.");
  if ("Access-Control-Allow-Origin" in corsHeadersFor(req)) {
    throw new Error("Une origine inconnue ne doit pas recevoir d'en-tête CORS.");
  }
});

Deno.test("autorise les appels sans en-tête Origin", () => {
  const req = new Request("https://edge.test");
  if (!isAllowedOrigin(req)) throw new Error("Les appels serveur-à-serveur doivent rester possibles.");
  if ("Access-Control-Allow-Origin" in corsHeadersFor(req)) {
    throw new Error("Aucune origine ne doit être annoncée sans en-tête Origin.");
  }
});
