import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "rocy-kyc-documents";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Méthode non autorisée." }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply({ error: "Session requise." }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return reply({ error: "Service KYC indisponible." }, 503);

    const caller = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await caller.auth.getUser();
    const user = userData?.user;
    if (userError || !user) return reply({ error: "Session invalide." }, 401);

    const { data: access, error: accessError } = await caller.rpc("rocy_mes_acces");
    if (accessError || access?.connecte !== true || access?.actif !== true || access?.est_admin_principal !== true) {
      return reply({ error: "Accès réservé à l'administrateur principal." }, 403);
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json();
    const action = body?.action;

    if (action === "liste") {
      const { data: dossiers, error } = await admin
        .from("rocy_dossiers_kyc")
        .select("id,user_id,document_type,statut,date_soumission,date_decision,motif_decision")
        .order("date_soumission", { ascending: false })
        .limit(100);
      if (error) return reply({ error: "Impossible de charger les dossiers KYC." }, 500);

      const ids = [...new Set((dossiers || []).map((d: any) => d.user_id))];
      let profiles: any[] = [];
      if (ids.length) {
        const { data, error: profileError } = await admin
          .from("profils")
          .select("id,nom,nom_complet,email,telephone,ville")
          .in("id", ids);
        if (profileError) return reply({ error: "Impossible de charger les profils KYC." }, 500);
        profiles = data || [];
      }
      const byId = new Map(profiles.map((p: any) => [p.id, p]));
      return reply({
        dossiers: (dossiers || []).map((d: any) => ({
          id: d.id,
          user_id: d.user_id,
          document_type: d.document_type,
          statut: d.statut,
          date_soumission: d.date_soumission,
          date_decision: d.date_decision,
          motif_decision: d.motif_decision,
          profil: byId.get(d.user_id) || null,
        })),
      });
    }

    if (action === "ouvrir") {
      const dossierId = String(body?.dossier_id || "");
      const { data: dossier, error } = await admin
        .from("rocy_dossiers_kyc")
        .select("id,document_path,document_mime,document_size,document_type,statut")
        .eq("id", dossierId)
        .maybeSingle();
      if (error || !dossier) return reply({ error: "Dossier KYC introuvable." }, 404);

      const { data: signed, error: signedError } = await admin.storage
        .from(BUCKET)
        .createSignedUrl(dossier.document_path, 120);
      if (signedError || !signed?.signedUrl) return reply({ error: "Impossible de générer le lien privé du document." }, 500);
      return reply({
        signed_url: signed.signedUrl,
        document_type: dossier.document_type,
        document_mime: dossier.document_mime,
        document_size: dossier.document_size,
        statut: dossier.statut,
        expiration_secondes: 120,
      });
    }

    if (action === "decider") {
      const dossierId = String(body?.dossier_id || "");
      const decision = String(body?.decision || "");
      const motif = typeof body?.motif === "string" ? body.motif.trim() : null;
      if (!/^[0-9a-fA-F-]{36}$/.test(dossierId) || !["verifie", "refuse"].includes(decision)) {
        return reply({ error: "Décision KYC invalide." }, 400);
      }
      if (decision === "refuse" && (!motif || motif.length < 5 || motif.length > 1000)) {
        return reply({ error: "Un motif de refus de 5 à 1 000 caractères est obligatoire." }, 400);
      }
      const { data, error } = await admin.rpc("rocy_kyc_enregistrer_decision", {
        p_dossier_id: dossierId,
        p_acteur_id: user.id,
        p_decision: decision,
        p_motif: motif,
      });
      if (error) return reply({ error: error.message || "Impossible d'enregistrer la décision." }, 400);
      return reply({ ok: true, resultat: data });
    }

    return reply({ error: "Action KYC inconnue." }, 400);
  } catch (error) {
    console.error("Erreur KYC administration:", error);
    return reply({ error: "Le traitement KYC a échoué." }, 500);
  }
});
