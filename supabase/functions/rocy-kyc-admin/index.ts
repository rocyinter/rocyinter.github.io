import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeadersFor, isAllowedOrigin } from "../_shared/kyc-security.ts";

const BUCKET = "rocy-kyc-documents";
function reply(req: Request, data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeadersFor(req), "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (!isAllowedOrigin(req)) return new Response("Origin non autorisée.", { status: 403 });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
  if (req.method !== "POST") return reply(req, { error: "Méthode non autorisée." }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply(req, { error: "Session requise." }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return reply(req, { error: "Service KYC indisponible." }, 503);

    const caller = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await caller.auth.getUser();
    const user = userData?.user;
    if (userError || !user) return reply(req, { error: "Session invalide." }, 401);

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json();
    const action = body?.action;
    const { data: accessState, error: accessStateError } = await caller.rpc("rocy_mes_acces");
    const isPrincipalAdmin = !accessStateError && accessState?.est_admin_principal === true;
    if (action === "dechiffrer_numero" && !isPrincipalAdmin) {
      const deniedId = String(body?.dossier_id || "");
      const { data: deniedDossier } = /^[0-9a-fA-F-]{36}$/.test(deniedId)
        ? await admin.from("rocy_dossiers_kyc").select("id").eq("id", deniedId).maybeSingle()
        : { data: null };
      const { error: deniedIdentityAuditError } = await admin.from("rocy_kyc_acces_identite_audit").insert({
        dossier_id: deniedDossier?.id || null,
        acteur_id: user.id,
        legal_reference: typeof body?.legal_reference === "string" ? body.legal_reference.trim().slice(0, 300) : null,
        justification: typeof body?.justification === "string" ? body.justification.trim().slice(0, 1000) : null,
        resultat: "refuse",
      });
      if (deniedIdentityAuditError) {
        console.error("Journal du refus de déchiffrement indisponible:", deniedIdentityAuditError.message);
        return reply(req, { error: "Le refus ne peut pas être journalisé. Accès toujours refusé." }, 503);
      }
      return reply(req, { error: "Le déchiffrement est réservé à l'administrateur principal." }, 403);
    }
    const { data: canManageKyc, error: accessError } = await caller.rpc("rocy_a_permission", { p_permission: "kyc.gerer" });
    if (accessError || canManageKyc !== true) {
      if (action === "ouvrir") {
        const deniedId = String(body?.dossier_id || "");
        const validId = /^[0-9a-fA-F-]{36}$/.test(deniedId);
        const { error: deniedAuditError } = await admin.from("rocy_kyc_document_acces_audit").insert({ dossier_id: validId ? deniedId : null, acteur_id: user.id, action: "ouverture_document", resultat: "refuse" });
        if (deniedAuditError) {
          console.error("Journal KYC refusé indisponible:", deniedAuditError.message);
          return reply(req, { error: "Le refus d'accès ne peut pas être journalisé. Accès toujours refusé." }, 503);
        }
      }
      if (action === "dechiffrer_numero") {
        const deniedId = String(body?.dossier_id || "");
        const { data: deniedDossier } = /^[0-9a-fA-F-]{36}$/.test(deniedId)
          ? await admin.from("rocy_dossiers_kyc").select("id").eq("id", deniedId).maybeSingle()
          : { data: null };
        const { error: deniedIdentityAuditError } = await admin.from("rocy_kyc_acces_identite_audit").insert({
          dossier_id: deniedDossier?.id || null,
          acteur_id: user.id,
          resultat: "refuse",
        });
        if (deniedIdentityAuditError) {
          console.error("Journal du refus d'identité indisponible:", deniedIdentityAuditError.message);
          return reply(req, { error: "Le refus ne peut pas être journalisé. Accès toujours refusé." }, 503);
        }
      }
      return reply(req, { error: "Permission de gestion KYC requise." }, 403);
    }

    if (action === "dechiffrer_numero") {
      const dossierId = String(body?.dossier_id || "");
      const legalReference = typeof body?.legal_reference === "string" ? body.legal_reference.trim() : "";
      const justification = typeof body?.justification === "string" ? body.justification.trim() : "";
      const { data: targetDossier } = /^[0-9a-fA-F-]{36}$/.test(dossierId)
        ? await admin.from("rocy_dossiers_kyc").select("id").eq("id", dossierId).maybeSingle()
        : { data: null };
      const auditBase = {
        dossier_id: targetDossier?.id || null,
        acteur_id: user.id,
        legal_reference: legalReference.slice(0, 300) || null,
        justification: justification.slice(0, 1000) || null,
      };
      if (!isPrincipalAdmin) {
        await admin.from("rocy_kyc_acces_identite_audit").insert({ ...auditBase, resultat: "refuse" });
        return reply(req, { error: "Le déchiffrement est réservé à l'administrateur principal." }, 403);
      }
      if (!/^[0-9a-fA-F-]{36}$/.test(dossierId) || legalReference.length < 3 || legalReference.length > 300 || justification.length < 10 || justification.length > 1000) {
        await admin.from("rocy_kyc_acces_identite_audit").insert({ ...auditBase, resultat: "refuse" });
        return reply(req, { error: "Référence légale et justification obligatoires." }, 400);
      }
      const { data: dossier, error: dossierError } = await admin
        .from("rocy_dossiers_kyc")
        .select("id,document_number_ciphertext,document_number_iv,document_number_key_version")
        .eq("id", dossierId).maybeSingle();
      if (dossierError || !dossier?.document_number_ciphertext || !dossier?.document_number_iv || dossier.document_number_key_version !== "v1") {
        await admin.from("rocy_kyc_acces_identite_audit").insert({ ...auditBase, resultat: "erreur" });
        return reply(req, { error: "Numéro chiffré indisponible pour ce dossier." }, 404);
      }
      const { data: audit, error: auditError } = await admin
        .from("rocy_kyc_acces_identite_audit")
        .insert({ ...auditBase, resultat: "autorise" })
        .select("id").single();
      if (auditError || !audit) return reply(req, { error: "Journalisation obligatoire indisponible : accès refusé." }, 503);
      try {
        const encodedKey = Deno.env.get("KYC_ENCRYPTION_KEY") || "";
        const rawKey = Uint8Array.from(atob(encodedKey), (ch) => ch.charCodeAt(0));
        if (rawKey.length !== 32) throw new Error("Invalid key");
        const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["decrypt"]);
        const iv = Uint8Array.from(atob(dossier.document_number_iv), (ch) => ch.charCodeAt(0));
        const ciphertext = Uint8Array.from(atob(dossier.document_number_ciphertext), (ch) => ch.charCodeAt(0));
        const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
        const documentNumber = new TextDecoder().decode(clear);
        return reply(req, { numero_piece: documentNumber, audit_id: audit.id });
      } catch {
        await admin.from("rocy_kyc_acces_identite_audit").update({ resultat: "erreur" }).eq("id", audit.id);
        return reply(req, { error: "Déchiffrement impossible. Aucun numéro n'a été retourné." }, 500);
      }
    }

    if (action === "liste") {
      const { data: dossiers, error } = await admin
        .from("rocy_dossiers_kyc")
        .select("id,user_id,document_type,statut,date_soumission,date_decision,motif_decision")
        .order("date_soumission", { ascending: false })
        .limit(100);
      if (error) return reply(req, { error: "Impossible de charger les dossiers KYC." }, 500);

      const ids = [...new Set((dossiers || []).map((d: any) => d.user_id))];
      let profiles: any[] = [];
      if (ids.length) {
        const { data, error: profileError } = await admin
          .from("profils")
          .select("id,nom,nom_complet,email,telephone,ville")
          .in("id", ids);
        if (profileError) return reply(req, { error: "Impossible de charger les profils KYC." }, 500);
        profiles = data || [];
      }
      const byId = new Map(profiles.map((p: any) => [p.id, p]));
      return reply(req, {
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
      if (error || !dossier) return reply(req, { error: "Dossier KYC introuvable." }, 404);

      const { data: audit, error: auditError } = await admin.from("rocy_kyc_document_acces_audit").insert({ dossier_id: dossier.id, acteur_id: user.id, action: "ouverture_document", resultat: "en_cours" }).select("id").single();
      if (auditError || !audit) return reply(req, { error: "La consultation ne peut pas être journalisée. Accès refusé." }, 503);
      const { data: signed, error: signedError } = await admin.storage
        .from(BUCKET)
        .createSignedUrl(dossier.document_path, 120);
      if (signedError || !signed?.signedUrl) {
        await admin.from("rocy_kyc_document_acces_audit").update({ resultat: "erreur" }).eq("id", audit.id);
        return reply(req, { error: "Impossible de générer le lien privé du document." }, 500);
      }
      const { error: confirmAuditError } = await admin.from("rocy_kyc_document_acces_audit").update({ resultat: "autorise" }).eq("id", audit.id);
      if (confirmAuditError) return reply(req, { error: "La consultation ne peut pas être confirmée dans le journal. Accès refusé." }, 503);
      return reply(req, {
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
        return reply(req, { error: "Décision KYC invalide." }, 400);
      }
      if (decision === "refuse" && (!motif || motif.length < 5 || motif.length > 1000)) {
        return reply(req, { error: "Un motif de refus de 5 à 1 000 caractères est obligatoire." }, 400);
      }
      const { data, error } = await admin.rpc("rocy_kyc_enregistrer_decision", {
        p_dossier_id: dossierId,
        p_acteur_id: user.id,
        p_decision: decision,
        p_motif: motif,
      });
      if (error) {
        console.error("Décision KYC:", error.message);
        return reply(req, { error: "Impossible d'enregistrer cette décision. Vérifie le dossier et réessaie." }, 409);
      }
      return reply(req, { ok: true, resultat: data });
    }

    return reply(req, { error: "Action KYC inconnue." }, 400);
  } catch (error) {
    console.error("Erreur KYC administration:", error);
    return reply(req, { error: "Le traitement KYC a échoué." }, 500);
  }
});
