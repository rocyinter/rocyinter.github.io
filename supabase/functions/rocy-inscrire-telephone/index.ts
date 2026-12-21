import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://rocyinter.com",
  "https://www.rocyinter.com",
  "https://rocyinter.github.io",
]);

function corsHeaders(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://rocyinter.com";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function response(data: Record<string, unknown>, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

function normaliserTelephone(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length > 40) return null;

  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("00")) digits = digits.slice(2);
  if (!digits || digits.length < 8 || digits.length > 15) return null;

  if (digits.startsWith("229")) {
    let national = digits.slice(3);
    if (national.length === 8) national = "01" + national;
    else if (national.length === 9 && national.startsWith("1")) national = "0" + national;
    if (national.length === 10 && national.startsWith("01")) return "+229" + national;
    return null;
  }

  if (raw.startsWith("+") || raw.startsWith("00")) return "+" + digits;
  if (digits.length === 10 && digits.startsWith("0")) return "+229" + digits;
  if (digits.length === 8) return "+22901" + digits;
  if (digits.length === 9 && digits.startsWith("1")) return "+2290" + digits;
  return "+" + digits;
}

function telephoneCandidates(value: string): string[] {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("229")) {
    const national = digits.slice(3);
    if (national.length === 10 && national.startsWith("01")) {
      return [...new Set(["+229" + national, "+229" + national.slice(1), "+229" + national.slice(2)])];
    }
    if (national.length === 9 && national.startsWith("1")) {
      return [...new Set(["+2290" + national, "+229" + national, "+229" + national.slice(1)])];
    }
    if (national.length === 8) {
      return [...new Set(["+22901" + national, "+2291" + national, "+229" + national])];
    }
  }
  return [value];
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
  const origin = req.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return response({ error: "Origine non autorisée." }, 403, origin);
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return response({ error: "Méthode non autorisée." }, 405, origin);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return response({ error: "Service temporairement indisponible." }, 503, origin);

    const body = await req.json();
    const telephone = normaliserTelephone(body?.telephone);
    const password = body?.password;
    const nom = String(body?.nom ?? "").trim();
    const role = String(body?.role ?? "acheteur");
    const pays = String(body?.pays ?? "").trim();
    const ville = String(body?.ville ?? "").trim();
    const typeVendeur = String(body?.type_vendeur ?? "particulier");
    const entreprise = {
      nom_entreprise: String(body?.nom_entreprise ?? "").trim(),
      pays_entreprise: String(body?.pays_entreprise ?? "").trim(),
      ville_entreprise: String(body?.ville_entreprise ?? "").trim(),
      telephone_entreprise: String(body?.telephone_entreprise ?? "").trim(),
      email_entreprise: String(body?.email_entreprise ?? "").trim(),
      ifu_entreprise: String(body?.ifu_entreprise ?? "").trim(),
      rccm_entreprise: String(body?.rccm_entreprise ?? "").trim(),
      gerant_prenom: String(body?.gerant_prenom ?? "").trim(),
      gerant_nom: String(body?.gerant_nom ?? "").trim(),
      adresse_entreprise: String(body?.adresse_entreprise ?? "").trim(),
    };

    if (!telephone || typeof password !== "string" || password.length < 8 || password.length > 256 ||
        !nom || nom.length > 200 || !["acheteur", "vendeur"].includes(role) ||
        pays.length > 100 || ville.length > 150 ||
        !["particulier", "entreprise"].includes(typeVendeur) ||
        (role === "acheteur" && typeVendeur !== "particulier") ||
        (typeVendeur === "entreprise" && (
          !entreprise.nom_entreprise || entreprise.nom_entreprise.length > 200 ||
          !entreprise.pays_entreprise || entreprise.pays_entreprise.length > 100 ||
          !entreprise.ville_entreprise || entreprise.ville_entreprise.length > 150 ||
          !entreprise.telephone_entreprise || entreprise.telephone_entreprise.length > 40 ||
          !/^\+?[0-9 ()-]{8,20}$/.test(entreprise.telephone_entreprise) ||
          !entreprise.email_entreprise || entreprise.email_entreprise.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entreprise.email_entreprise) ||
          !entreprise.ifu_entreprise || entreprise.ifu_entreprise.length > 80 ||
          !entreprise.rccm_entreprise || entreprise.rccm_entreprise.length > 80 ||
          !entreprise.gerant_prenom || entreprise.gerant_prenom.length > 100 ||
          !entreprise.gerant_nom || entreprise.gerant_nom.length > 100 ||
          !entreprise.adresse_entreprise || entreprise.adresse_entreprise.length > 250
        )) ||
        body?.conditions_acceptees !== true) {
      return response({ error: "Vérifie les informations saisies puis réessaie." }, 400, origin);
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const ip = req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") || "unknown";
    const ipHash = await hmacHex(serviceKey, "ip:" + ip);
    const phoneHash = await hmacHex(serviceKey, "phone:" + telephone);

    const { data: allowed, error: rateError } = await admin.rpc("rocy_auth_rate_limit", {
      p_action: "signup",
      p_ip_hash: ipHash,
      p_identifier_hash: phoneHash,
    });
    if (rateError) {
      console.error("Limitation inscription téléphone indisponible:", rateError);
      return response({ error: "Inscription temporairement indisponible. Réessaie plus tard." }, 503, origin);
    }
    if (allowed !== true) {
      return response({ error: "Trop de tentatives. Réessaie plus tard." }, 429, origin);
    }

    const telephoneVariantes = telephoneCandidates(telephone);
    const telephoneEntreprise = typeVendeur === "entreprise"
      ? normaliserTelephone(entreprise.telephone_entreprise)
      : null;
    const telephoneEntrepriseVariantes = telephoneEntreprise
      ? telephoneCandidates(telephoneEntreprise)
      : [];

    const verifications = await Promise.all([
      admin.from("profils").select("id").in("telephone", telephoneVariantes).limit(1),
      admin.from("profils").select("id").in("telephone_entreprise", telephoneVariantes).limit(1),
      ...(telephoneEntrepriseVariantes.length ? [
        admin.from("profils").select("id").in("telephone", telephoneEntrepriseVariantes).limit(1),
        admin.from("profils").select("id").in("telephone_entreprise", telephoneEntrepriseVariantes).limit(1),
      ] : []),
    ]);

    if (verifications.some((result) => result.error)) {
      console.error("Vérification des numéros avant inscription:", verifications.find((result) => result.error)?.error);
      return response({ error: "Inscription temporairement indisponible." }, 503, origin);
    }
    if (verifications.some((result) => result.data && result.data.length > 0)) {
      return response({ error: "Cet email ou ce numéro de téléphone est déjà associé à un compte. Connecte-toi ou récupère ton accès." }, 409, origin);
    }

    const emailTechnique = telephone.replace(/\D/g, "") + "@rocyinter.bj";
    const { data, error } = await admin.auth.admin.createUser({
      email: emailTechnique,
      password,
      email_confirm: true,
      user_metadata: {
        nom_complet: nom,
        nom,
        telephone,
        role,
        pays,
        ville,
        conditions_acceptees: true,
        type_vendeur: role === "vendeur" ? typeVendeur : "particulier",
        ...(role === "vendeur" && typeVendeur === "entreprise" ? entreprise : {}),
      },
    });

    if (error || !data?.user) {
      console.warn("Création du compte téléphone refusée:", error?.message || "utilisateur absent");
      return response({ error: "Impossible de créer ce compte. Vérifie le numéro ou connecte-toi si tu possèdes déjà un compte." }, 400, origin);
    }

    return response({ success: true, user_id: data.user.id }, 200, origin);
  } catch (error) {
    console.error("Inscription téléphone ROCYINTER:", error);
    return response({ error: "Impossible de terminer l'inscription pour le moment." }, 500, origin);
  }
});
