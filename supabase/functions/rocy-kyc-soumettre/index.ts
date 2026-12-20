import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeadersFor, isAllowedOrigin } from "../_shared/kyc-security.ts";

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
  const rawKeyBuffer = new Uint8Array(rawKey).buffer;
  const key = await crypto.subtle.importKey("raw", rawKeyBuffer, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(value);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return { ciphertext: toBase64(new Uint8Array(encrypted)), iv: toBase64(iv) };
}

function reply(req: Request, data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeadersFor(req), "Content-Type": "application/json" },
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

async function nettoyerDepotsExpires(admin: any) {
  const stats = { examines: 0, nettoyes: 0, consommes: 0, echecs: 0 };
  const { data: depots, error } = await admin.rpc("rocy_kyc_prendre_depots_expires", { p_limit: 25 });
  if (error) {
    console.warn("Nettoyage KYC différé:", error.message);
    return { ...stats, erreur: true };
  }
  const libererPourNouvelEssai = async (id: string) => {
    const { error: releaseError } = await admin.from("rocy_kyc_depots")
      .update({ statut: "en_attente", updated_at: new Date().toISOString() })
      .eq("id", id).eq("statut", "nettoyage_en_cours");
    if (releaseError) console.warn("Réouverture du dépôt pour nouvel essai impossible:", releaseError.message);
    return !releaseError;
  };
  for (const depot of depots || []) {
    stats.examines++;
    const { data: dossier, error: dossierError } = await admin.from("rocy_dossiers_kyc").select("id").eq("document_path", depot.object_path).maybeSingle();
    if (dossierError) {
      stats.echecs++;
      await libererPourNouvelEssai(depot.id);
      continue;
    }
    if (dossier) {
      const { error: consumeError } = await admin.from("rocy_kyc_depots")
        .update({ statut: "consomme", updated_at: new Date().toISOString() })
        .eq("id", depot.id).eq("statut", "nettoyage_en_cours");
      if (consumeError) {
        stats.echecs++;
        await libererPourNouvelEssai(depot.id);
      } else stats.consommes++;
      continue;
    }
    const { error: removeError } = await admin.storage.from(BUCKET).remove([depot.object_path]);
    if (removeError) {
      console.warn("Nettoyage du document KYC différé:", removeError.message);
      stats.echecs++;
      await libererPourNouvelEssai(depot.id);
      continue;
    }
    const { error: updateError } = await admin.from("rocy_kyc_depots")
      .update({ statut: "nettoye", updated_at: new Date().toISOString() })
      .eq("id", depot.id).eq("statut", "nettoyage_en_cours");
    if (updateError) {
      console.warn("Statut du dépôt KYC non actualisé:", updateError.message);
      stats.echecs++;
    } else stats.nettoyes++;
  }
  return { ...stats, erreur: false };
}

Deno.serve(async (req: Request) => {
  if (!isAllowedOrigin(req)) return new Response("Origin non autorisée.", { status: 403 });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
  if (req.method !== "POST") return reply(req, { error: "Méthode non autorisée." }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return reply(req, { error: "Service KYC indisponible." }, 503);

    const body = await req.json();
    const action = body?.action;
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Appel planifié authentifié par HMAC horodaté ; aucun JWT administratif dans la file pg_net.
    if (action === "nettoyer") {
      const timestamp = req.headers.get("x-rocy-kyc-timestamp") || "";
      const signature = req.headers.get("x-rocy-kyc-signature") || "";
      const { data: signatureValid, error: signatureError } = await admin.rpc(
        "rocy_kyc_verifier_signature_nettoyage",
        { p_timestamp: timestamp, p_signature: signature },
      );
      if (signatureError || signatureValid !== true) {
        console.warn("Validation de signature du nettoyage KYC refusée:", signatureError?.message);
        return reply(req, { error: "Authentification du nettoyage refusée." }, 403);
      }
      const nettoyage = await nettoyerDepotsExpires(admin);
      return reply(req, { ok: !nettoyage.erreur && nettoyage.echecs === 0, nettoyage }, nettoyage.erreur ? 503 : 200);
    }

    if (!authorization.startsWith("Bearer ")) return reply(req, { error: "Session requise." }, 401);
    const caller = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await caller.auth.getUser();
    const user = userData?.user;
    if (userError || !user) return reply(req, { error: "Session invalide." }, 401);

    await nettoyerDepotsExpires(admin);
    const documentType = String(body?.document_type || "");

    if (action !== "annuler" && !ALLOWED_TYPES.has(documentType)) return reply(req, { error: "Type de pièce non accepté." }, 400);

    if (action === "initier") {
      const mime = String(body?.document_mime || "");
      const size = Number(body?.document_size);
      if (!ALLOWED_MIME.has(mime) || !Number.isInteger(size) || size < 1 || size > MAX_SIZE) {
        return reply(req, { error: "Fichier invalide : JPG, PNG, WEBP ou PDF, 6 Mo maximum." }, 400);
      }

      const { data: dossier, error: dossierError } = await admin
        .from("rocy_dossiers_kyc")
        .select("statut")
        .eq("user_id", user.id)
        .maybeSingle();
      if (dossierError) return reply(req, { error: "Impossible de vérifier le dossier KYC." }, 500);
      if (dossier?.statut === "en_attente" || dossier?.statut === "verifie") {
        return reply(req, { error: dossier.statut === "verifie" ? "Identité déjà vérifiée." : "Une demande KYC est déjà en cours." }, 409);
      }

      const { data: profile, error: profileError } = await admin
        .from("profils")
        .select("kyc_verifie,kyc_statut")
        .eq("id", user.id)
        .maybeSingle();
      if (profileError || !profile) return reply(req, { error: "Profil introuvable." }, 404);
      if (profile.kyc_verifie === true || profile.kyc_statut === "verifie") {
        return reply(req, { error: "Identité déjà vérifiée." }, 409);
      }

      const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" } as Record<string, string>)[mime];
      const path = user.id + "/" + crypto.randomUUID() + "/piece." + ext;
      // Enregistrer le dépôt avant d'émettre l'URL signée : même si la suite échoue,
      // tout chemin potentiellement téléversable reste suivi par le nettoyage.
      const { error: depotError } = await admin.from("rocy_kyc_depots").insert({
        user_id: user.id,
        object_path: path,
        statut: "en_attente",
        expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      });
      if (depotError) {
        console.error("Enregistrement du dépôt KYC:", depotError.message);
        return reply(req, { error: "Préparation du dépôt impossible." }, 503);
      }
      const { data: signed, error: signedError } = await admin.storage
        .from(BUCKET)
        .createSignedUploadUrl(path, { upsert: false });
      if (signedError || !signed?.token) {
        console.error("Création URL de dépôt KYC:", signedError);
        const { error: cleanupError } = await admin.from("rocy_kyc_depots")
          .update({ statut: "nettoye", updated_at: new Date().toISOString() })
          .eq("object_path", path).eq("statut", "en_attente");
        if (cleanupError) console.warn("Suivi du dépôt KYC à reprendre:", cleanupError.message);
        return reply(req, { error: "Impossible de préparer le dépôt sécurisé." }, 500);
      }
      return reply(req, { path, token: signed.token });
    }

    if (action === "annuler") {
      const path = String(body?.object_path || "");
      const pattern = new RegExp("^" + user.id + "/[0-9a-fA-F-]{36}/piece\\.(jpg|png|webp|pdf)$");
      if (!pattern.test(path)) return reply(req, { error: "Chemin de dépôt invalide." }, 400);
      const { data: cancellation, error: cancellationError } = await admin.rpc("rocy_kyc_prendre_depot_pour_annulation", {
        p_user_id: user.id,
        p_object_path: path,
      });
      if (cancellationError) {
        console.error("Réservation de l'annulation KYC:", cancellationError.message);
        return reply(req, { error: "Vérification du dépôt impossible. Réessaie plus tard." }, 503);
      }
      if (cancellation === "absent" || cancellation === "consomme") return reply(req, { ok: true });
      if (cancellation !== "annulation_autorisee") {
        return reply(req, { error: "Ce dépôt ne peut plus être annulé." }, 409);
      }
      const { error: removeError } = await admin.storage.from(BUCKET).remove([path]);
      if (removeError) {
        console.warn("Suppression du dépôt KYC différée:", removeError.message);
        await admin.from("rocy_kyc_depots")
          .update({ statut: "en_attente", updated_at: new Date().toISOString() })
          .eq("user_id", user.id).eq("object_path", path).eq("statut", "nettoyage_en_cours");
        return reply(req, { error: "Nettoyage différé après expiration." }, 503);
      }
      const { error: cleanError } = await admin.from("rocy_kyc_depots")
        .update({ statut: "nettoye", updated_at: new Date().toISOString() })
        .eq("user_id", user.id).eq("object_path", path).eq("statut", "nettoyage_en_cours");
      if (cleanError) return reply(req, { error: "Fichier supprimé ; suivi du nettoyage à réessayer." }, 503);
      return reply(req, { ok: true });
    }
    if (action === "soumettre") {
      const path = String(body?.object_path || "");
      const pattern = new RegExp("^" + user.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/[0-9a-fA-F-]{36}/piece\\.(jpg|png|webp|pdf)$");
      if (!pattern.test(path)) return reply(req, { error: "Chemin de document invalide." }, 400);
      const { data: depot, error: depotLookupError } = await admin.from("rocy_kyc_depots").select("id").eq("user_id", user.id).eq("object_path", path).eq("statut", "en_attente").gt("expires_at", new Date().toISOString()).maybeSingle();
      if (depotLookupError || !depot) return reply(req, { error: "Dépôt expiré ou invalide. Prépare un nouvel envoi." }, 403);
      const nettoyerDepot = async () => {
        const { error: removeError } = await admin.storage.from(BUCKET).remove([path]);
        if (removeError) {
          console.warn("Suppression du dépôt KYC différée:", removeError.message);
          return false;
        }
        const { error: updateError } = await admin.from("rocy_kyc_depots")
          .update({ statut: "nettoye", updated_at: new Date().toISOString() })
          .eq("id", depot.id);
        if (updateError) {
          console.warn("Statut du dépôt KYC non actualisé:", updateError.message);
          return false;
        }
        return true;
      };
      const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(path);
      if (downloadError || !file) return reply(req, { error: "Document introuvable dans le dépôt privé." }, 400);
      if (file.size < 1 || file.size > MAX_SIZE) {
        await nettoyerDepot();
        return reply(req, { error: "Le document dépasse la limite de 6 Mo ou est vide." }, 400);
      }

      const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const mime = detectMime(header);
      const extension = path.split(".").pop()?.toLowerCase();
      const expectedExtension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" } as Record<string, string>)[mime || ""];
      if (!mime || !ALLOWED_MIME.has(mime) || extension !== expectedExtension) {
        await nettoyerDepot();
        return reply(req, { error: "Le contenu du fichier ne correspond pas à un format autorisé." }, 400);
      }

      const documentNumber = typeof body?.document_number === "string" ? body.document_number.trim() : "";
      if (documentNumber.length < 3 || documentNumber.length > 100) {
        await nettoyerDepot();
        return reply(req, { error: "Le numéro de pièce doit contenir entre 3 et 100 caractères." }, 400);
      }
      let encryptedNumber: { ciphertext: string; iv: string };
      try { encryptedNumber = await chiffrerNumeroPiece(documentNumber); }
      catch (error) { await nettoyerDepot(); console.error("Chiffrement KYC indisponible:", error); return reply(req, { error: "Traitement sécurisé momentanément indisponible." }, 503); }

      const { data: saved, error: saveError } = await admin.rpc("rocy_kyc_enregistrer_soumission_chiffree_v2", {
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
        console.error("Enregistrement du dossier KYC:", saveError.message);
        const { error: removeError } = await admin.storage.from(BUCKET).remove([path]);
        if (!removeError) {
          const { error: cleanError } = await admin.from("rocy_kyc_depots")
            .update({ statut: "nettoye", updated_at: new Date().toISOString() })
            .eq("id", depot.id).eq("statut", "en_attente");
          if (cleanError) console.warn("Suivi du dépôt KYC à reprendre:", cleanError.message);
        } else console.warn("Suppression du dépôt KYC à reprendre:", removeError.message);
        return reply(req, { error: "Impossible d'enregistrer la demande KYC. Réessaie plus tard." }, 500);
      }

      const result = typeof saved === "string" ? JSON.parse(saved) : saved;
      if (result?.previous_path && result.previous_path !== path) {
        const { error: removeError } = await admin.storage.from(BUCKET).remove([result.previous_path]);
        if (removeError) {
          console.warn("Ancien document KYC non supprimé:", removeError.message);
          // Le document précédent n'est plus rattaché au dossier : le remettre
          // dans la file d'expiration pour que le nettoyage puisse réessayer.
          const { error: retryError } = await admin.from("rocy_kyc_depots")
            .update({
              statut: "en_attente",
              expires_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("user_id", user.id)
            .eq("object_path", result.previous_path)
            .eq("statut", "consomme");
          if (retryError) console.warn("Reprise du nettoyage de l'ancien document impossible:", retryError.message);
        } else {
          const { error: markError } = await admin.from("rocy_kyc_depots")
            .update({ statut: "nettoye", updated_at: new Date().toISOString() })
            .eq("user_id", user.id).eq("object_path", result.previous_path);
          if (markError) console.warn("Suivi de suppression de l'ancien document KYC:", markError.message);
        }
      }
      return reply(req, { ok: true, statut: "en_attente" });
    }

    return reply(req, { error: "Action KYC inconnue." }, 400);
  } catch (error) {
    console.error("Erreur KYC soumission:", error);
    return reply(req, { error: "Le traitement KYC a échoué. Réessaie plus tard." }, 500);
  }
});
