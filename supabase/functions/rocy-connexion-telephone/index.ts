import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-forwarded-for",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function telephoneCandidates(value: unknown): string[] {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length > 40) return [];

  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("00")) digits = digits.slice(2);
  if (!digits || digits.length < 8 || digits.length > 15) return [];

  if (raw.startsWith("+") || raw.startsWith("00")) {
    if (digits.startsWith("229")) {
      const national = digits.slice(3);
      if (national.length === 10 && national.startsWith("0")) {
        return [...new Set(["+229" + national, "+229" + national.slice(1)])];
      }
    }
    return ["+" + digits];
  }

  // Les numéros béninois peuvent être saisis localement avec le zéro
  // initial ou avec l'indicatif +229.
  if (digits.length === 10 && digits.startsWith("0")) {
    return [...new Set(["+229" + digits.slice(1), "+229" + digits])];
  }
  if (digits.length === 8 || digits.length === 9) {
    return ["+229" + digits];
  }
  return ["+" + digits];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return response({ error: "Méthode non autorisée." }, 405);
  }

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) {
      return response({ error: "Service temporairement indisponible." }, 503);
    }

    const body = await req.json();
    const telephone = body?.telephone;
    const password = body?.password;
    const candidates = telephoneCandidates(telephone);

    if (
      candidates.length === 0 ||
      typeof password !== "string" ||
      password.length < 1 ||
      password.length > 256
    ) {
      return response({ error: "Identifiants incorrects." }, 400);
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const auth = createClient(url, anonKey, {
      global: {
        headers: {
          "X-Forwarded-For": req.headers.get("x-forwarded-for") || "",
        },
      },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // La recherche privée du téléphone reste côté serveur.
    // Aucun email ni détail d'existence du compte n'est renvoyé au client.
    const { data: profiles, error: profileError } = await admin
      .from("profils")
      .select("id,email,telephone")
      .in("telephone", candidates)
      .limit(2);

    if (profileError || !profiles || profiles.length !== 1) {
      return response({ error: "Identifiants incorrects." }, 401);
    }

    const profile = profiles[0];
    let authResult: any = null;

    // Compatibilité avec les comptes existants créés avec un email
    // interne/technique : l'utilisateur n'a jamais à le connaître.
    if (typeof profile.email === "string" && profile.email.includes("@")) {
      authResult = await auth.auth.signInWithPassword({
        email: profile.email,
        password,
      });
    } else {
      // Compatibilité future avec les comptes Supabase natifs téléphone.
      authResult = await auth.auth.signInWithPassword({
        phone: profile.telephone,
        password,
      });
    }

    if (authResult?.error || !authResult?.data?.session) {
      return response({ error: "Identifiants incorrects." }, 401);
    }

    const session = authResult.data.session;
    return response({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
  } catch (error) {
    console.error("Échec connexion téléphone ROCYINTER:", error);
    return response({ error: "Connexion impossible pour le moment." }, 500);
  }
});
