import { createClient } from "npm:@supabase/supabase-js@2";

function reply(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply({ error: "Méthode non autorisée." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!url || !serviceKey) return reply({ error: "Configuration serveur indisponible." }, 503);

    const timestamp = req.headers.get("x-rocy-taux-timestamp") || "";
    const signature = req.headers.get("x-rocy-taux-signature") || "";
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: signatureValid, error: signatureError } = await admin.rpc(
      "rocy_taux_verifier_signature_refresh",
      { p_timestamp: timestamp, p_signature: signature },
    );
    if (signatureError || signatureValid !== true) {
      console.warn("Signature de rafraîchissement des taux refusée:", signatureError?.message);
      return reply({ error: "Authentification refusée." }, 403);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let response: Response;
    try {
      response = await fetch("https://open.er-api.com/v6/latest/XOF", {
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) return reply({ error: "Fournisseur de taux indisponible." }, 502);

    const data = await response.json();
    const updatedAt = Number(data?.time_last_update_unix);
    const ageSeconds = Math.floor(Date.now() / 1000) - updatedAt;
    const required = ["EUR", "USD", "GBP", "NGN", "GHS"];
    const rates: Record<string, number> = { XOF: 1 };
    for (const currency of required) rates[currency] = Number(data?.rates?.[currency]);

    if (
      data?.result !== "success" ||
      data?.base_code !== "XOF" ||
      !Number.isFinite(updatedAt) ||
      ageSeconds < -300 ||
      ageSeconds > 36 * 60 * 60 ||
      required.some((currency) => !Number.isFinite(rates[currency]) || rates[currency] <= 0)
    ) {
      return reply({ error: "Réponse du fournisseur invalide ou trop ancienne." }, 502);
    }

    const { error: saveError } = await admin.from("rocy_taux_change_cache").upsert({
      base_code: "XOF",
      rates,
      provider_updated_at: new Date(updatedAt * 1000).toISOString(),
      fetched_at: new Date().toISOString(),
      provider: "ExchangeRate-API",
    }, { onConflict: "base_code" });

    if (saveError) {
      console.error("Écriture du cache de taux impossible:", saveError.message);
      return reply({ error: "Enregistrement du cache impossible." }, 500);
    }

    return reply({
      ok: true,
      base_code: "XOF",
      provider_updated_at: new Date(updatedAt * 1000).toISOString(),
      currencies: required.length,
    });
  } catch (error) {
    console.error("Actualisation planifiée des taux échouée:", error);
    return reply({ error: "Actualisation des taux impossible." }, 500);
  }
});
