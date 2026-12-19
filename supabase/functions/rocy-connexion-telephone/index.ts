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

  if (digits.startsWith("229")) {
    const national = digits.slice(3);
    if (national.length === 10 && national.startsWith("01")) {
      return [...new Set([
        "+229" + national,
        "+229" + national.slice(1),
        "+229" + national.slice(2),
      ])];
    }
    if (national.length === 9 && national.startsWith("1")) {
      return [...new Set([
        "+2290" + national,
        "+229" + national,
        "+229" + national.slice(1),
      ])];
    }
    if (national.length === 8) {
      return [...new Set(["+22901" + national, "+2291" + national, "+229" + national])];
    }
  }

  if (raw.startsWith("+") || raw.startsWith("00")) return ["+" + digits];
  if (digits.length === 10 && digits.startsWith("01")) {
    return [...new Set([
      "+229" + digits,
      "+229" + digits.slice(1),
      "+229" + digits.slice(2),
    ])];
  }
  if (digits.length === 9 && digits.startsWith("1")) {
    return [...new Set(["+2290" + digits, "+229" + digits, "+229" + digits.slice(1)])];
  }
  if (digits.length === 8) {
    return [...new Set(["+22901" + digits, "+2291" + digits, "+229" + digits])];
  }
  return ["+" + digits];
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Méthode non autorisée." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return response({ error: "Service temporairement indisponible." }, 503);

    const body = await req.json();
    const telephone = body?.telephone;
    const password = body?.password;
    const candidates = telephoneCandidates(telephone);
    if (candidates.length === 0 || typeof password !== "string" || password.length < 1 || password.length > 256) {
      return response({ error: "Identifiants incorrects." }, 400);
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const ip = req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") || "unknown";
    const ipHash = await hmacHex(serviceKey, "ip:" + ip);
    const identifierHash = await hmacHex(serviceKey, "phone:" + candidates.slice().sort().join("|"));
    const { data: allowed, error: rateError } = await admin.rpc("rocy_auth_rate_limit", {
      p_action: "login",
      p_ip_hash: ipHash,
      p_identifier_hash: identifierHash,
    });
    if (rateError) {
      console.error("Limitation connexion téléphone indisponible:", rateError);
      return response({ error: "Connexion temporairement indisponible. Réessaie plus tard." }, 503);
    }
    if (allowed !== true) return response({ error: "Trop de tentatives. Réessaie plus tard." }, 429);

    const auth = createClient(url, anonKey, {
      global: { headers: { "X-Forwarded-For": req.headers.get("x-forwarded-for") || "" } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: profiles, error: profileError } = await admin
      .from("profils")
      .select("id,telephone")
      .in("telephone", candidates)
      .limit(2);
    if (profileError || !profiles || profiles.length !== 1) return response({ error: "Identifiants incorrects." }, 401);

    const profile = profiles[0];
    const { data: authData, error: authUserError } = await admin.auth.admin.getUserById(profile.id);
    const authUser = authData?.user;
    if (authUserError || !authUser) return response({ error: "Identifiants incorrects." }, 401);

    let authResult: any;
    if (typeof authUser.email === "string" && authUser.email.includes("@")) {
      authResult = await auth.auth.signInWithPassword({ email: authUser.email, password });
    } else {
      authResult = await auth.auth.signInWithPassword({ phone: profile.telephone, password });
    }
    if (authResult?.error || !authResult?.data?.session) return response({ error: "Identifiants incorrects." }, 401);

    if (authUser.email) {
      const isRealEmail = !authUser.email.toLowerCase().endsWith("@rocyinter.bj");
      const { error: syncError } = await admin.from("profils").update({
        email: authUser.email,
        email_verifie: !!authUser.email_confirmed_at && isRealEmail,
      }).eq("id", profile.id);
      if (syncError) console.warn("Synchronisation email profil après connexion téléphone:", syncError.message);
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
