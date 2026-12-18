import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "rocy-kyc-documents";
const MAX_SIZE = 6 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["cni", "passeport", "permis"]);
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function chiffrerNumeroPiece(value: string): Promise<{ ciphertext: string; iv: string }> {
  const encodedKey = Deno.env.get("KYC_ENCRYPTION_KEY") || "";
  let rawKey: Uint8Array;
  try {
    const binary = atob(encodedKey);
    rawKey = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  } catch {
    throw new Error("Clé de chiffrement KYC invalide.");
  }
  if (rawKey.length !== 32) throw new Error("Clé de chiffrement KYC invalide.");
  const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(value);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return { ciphertext: toBase64(new Uint8Array(encrypted)), iv: toBase64(iv) };
}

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

function detectMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  return null;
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

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json();
    const action = body?.action;
    const documentType = String(body?.document_type || "");

    if (!ALLOWED_TYPES.has(documentType)) return reply({ error: "Type de pièce non accepté." }, 400);

    if (action === "initier") {
      const mime = String(body?.document_mime || "");
      const size = Number(body?.document_size);
      if (!ALLOWED_MIME.has(mime) || !Number.isInteger(size) || size < 1 || size > MAX_SIZE) {
        return reply({ error: "Fichier invalide : JPG, PNG, WEBP ou PDF, 6 Mo maximum." }, 400);
      }

      const { data: dossier, error: dossierError } = await admin
        .from("rocy_dossiers_kyc")
        .select("statut")
        .eq("user_id", user.id)
        .maybeSingle();
      if (dossierError) return reply({ error: "Impossible de vérifier le dossier KYC." }, 500);
      if (dossier?.statut === "en_attente" || dossier?.statut === "verifie") {
        return reply({ error: dossier.statut === "verifie" ? "Identité déjà vérifiée." : "Une demande KYC est déjà en cours." }, 409);
      }

      const { data: profile, error: profileError } = await admin
        .from("profils")
        .select("kyc_verifie,kyc_statut")
        .eq("id", user.id)
        .maybeSingle();
      if (profileError || !profile) return reply({ error: "Profil introuvable." }, 404);
      if (profile.kyc_verifie === true || profile.kyc_statut === "verifie") {
        return reply({ error: "Identité déjà vérifiée." }, 409);
      }

      const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" } as Record<string, string>)[mime];
      const path = user.id + "/" + crypto.randomUUID() + "/piece." + ext;
      const { data: signed, error: signedError } = await admin.storage
        .from(BUCKET)
        .createSignedUploadUrl(path, { upsert: false });
      if (signedError || !signed?.token) {
        console.error("Création URL de dépôt KYC:", signedError);
        return reply({ error: "Impossible de préparer le dépôt sécurisé." }, 500);
      }
      return reply({ path, token: signed.token });
    }

    if (action === "soumettre") {
      const path = String(body?.object_path || "");
      const pattern = new RegExp("^" + user.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/[0-9a-fA-F-]{36}/piece\\.(jpg|png|webp|pdf)$");
      if (!pattern.test(path)) return reply({ error: "Chemin de document invalide." }, 400);

      const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(path);
      if (downloadError || !file) return reply({ error: "Document introuvable dans le dépôt privé." }, 400);
      if (file.size < 1 || file.size > MAX_SIZE) {
        await admin.storage.from(BUCKET).remove([path]);
        return reply({ error: "Le document dépasse la limite de 6 Mo ou est vide." }, 400);
      }

      const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const mime = detectMime(header);
      const extension = path.split(".").pop()?.toLowerCase();
      const expectedExtension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" } as Record<string, string>)[mime || ""];
      if (!mime || !ALLOWED_MIME.has(mime) || extension !== expectedExtension) {
        await admin.storage.from(BUCKET).remove([path]);
        return reply({ error: "Le contenu du fichier ne correspond pas à un format autorisé." }, 400);
      }

      const documentNumber = typeof body?.document_number === "string" ? body.document_number.trim() : "";
      if (documentNumber.length < 3 || documentNumber.length > 100) {
        return reply({ error: "Le numéro de pièce doit contenir entre 3 et 100 caractères." }, 400);
      }
      const encryptedNumber = await chiffrerNumeroPiece(documentNumber);

      const { data: saved, error: saveError } = await admin.rpc("rocy_kyc_enregistrer_soumission_chiffree", {
        p_user_id: user.id,
        p_document_type: documentType,
        p_document_path: path,
        p_document_mime: mime,
        p_document_size: file.size,
        p_ciphertext: encryptedNumber.ciphertext,
        p_iv: encryptedNumber.iv,
        p_key_version: "v1",
      });
      if (saveError) {
        await admin.storage.from(BUCKET).remove([path]);
        return reply({ error: saveError.message || "Impossible d'enregistrer le dossier KYC." }, 400);
      }

      const result = typeof saved === "string" ? JSON.parse(saved) : saved;
      if (result?.previous_path && result.previous_path !== path) {
        const { error: removeError } = await admin.storage.from(BUCKET).remove([result.previous_path]);
        if (removeError) console.warn("Ancien document KYC non supprimé:", removeError.message);
      }
      return reply({ ok: true, statut: "en_attente" });
    }

    return reply({ error: "Action KYC inconnue." }, 400);
  } catch (error) {
    console.error("Erreur KYC soumission:", error);
    return reply({ error: "Le traitement KYC a échoué. Réessaie plus tard." }, 500);
  }
});
