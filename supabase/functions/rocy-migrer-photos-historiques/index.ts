import { createClient } from "npm:@supabase/supabase-js@2";

const ADMIN_PRINCIPAL_ID = "70220846-67a5-4f26-ac18-59adf380d9a0";
const BUCKET = "photos-produits";
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const ORIGINAL_BUCKET_LIMIT = "5MB";
const TEMP_BUCKET_LIMIT = "20MB";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function uniquePhotos(product: Record<string, unknown>): string[] {
  const values: string[] = [];
  for (const key of ["photos", "images", "image_urls"]) {
    const list = product[key];
    if (Array.isArray(list)) {
      for (const value of list) {
        if (typeof value === "string" && value.trim()) values.push(value.trim());
      }
    }
  }
  for (const key of ["photo", "photo_url", "image", "image_url"]) {
    const value = product[key];
    if (typeof value === "string" && value.trim()) values.push(value.trim());
  }
  return [...new Set(values)].slice(0, 3);
}

function decodeDataUrl(value: string): { bytes: Uint8Array; mime: string; ext: string } {
  const match = value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) throw new Error("Format de photo historique non pris en charge.");
  const mime = match[1].toLowerCase();
  const base64 = match[2].replace(/\s/g, "");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) {
    throw new Error("Une photo historique dépasse la limite temporaire autorisée.");
  }
  const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
  return { bytes, mime, ext };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { success: false, message: "Méthode non autorisée." });

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) {
      return reply(401, { success: false, message: "Connexion administrateur requise." });
    }

    const url = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!url || !anonKey || !serviceKey) {
      return reply(503, { success: false, message: "Service de migration indisponible." });
    }

    const authClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser();
    if (authError || !authData.user) {
      return reply(401, { success: false, message: "Session invalide ou expirée." });
    }
    if (authData.user.id !== ADMIN_PRINCIPAL_ID) {
      return reply(403, { success: false, message: "Cette opération est réservée à l'administrateur principal." });
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: idRows, error: idsError } = await admin
      .from("produits")
      .select("id")
      .order("id", { ascending: true })
      .limit(500);
    if (idsError || !idRows) {
      return reply(500, { success: false, message: "Impossible de lire les annonces à migrer." });
    }

    let bucketLimitRaised = false;
    let migratedProducts = 0;
    let migratedPhotos = 0;
    let scanned = 0;
    const errors: string[] = [];

    try {
      for (const row of idRows) {
        scanned++;
        const { data: product, error: productError } = await admin
          .from("produits")
          .select("id,vendeur_id,user_id,photo,photo_url,image,image_url,photos,images,image_urls")
          .eq("id", row.id)
          .maybeSingle();

        if (productError || !product) {
          errors.push("Annonce " + row.id + " : lecture impossible.");
          continue;
        }

        let photos: string[];
        try {
          photos = uniquePhotos(product as Record<string, unknown>);
        } catch {
          errors.push("Annonce " + row.id + " : lecture des photos impossible.");
          continue;
        }

        if (!photos.some((value) => value.startsWith("data:image/"))) continue;

        if (!bucketLimitRaised) {
          const { error: limitError } = await admin.storage.updateBucket(BUCKET, {
            fileSizeLimit: TEMP_BUCKET_LIMIT,
            allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
          });
          if (limitError) throw new Error("Impossible d'ouvrir temporairement la limite de transfert.");
          bucketLimitRaised = true;
        }

        const ownerId = String(product.vendeur_id || product.user_id || ADMIN_PRINCIPAL_ID);
        if (!/^[0-9a-f-]{36}$/i.test(ownerId)) {
          errors.push("Annonce " + row.id + " : propriétaire invalide, photo conservée.");
          continue;
        }

        const finalUrls: string[] = [];
        const uploadedPaths: string[] = [];
        try {
          for (let i = 0; i < photos.length; i++) {
            const source = photos[i];
            if (!source.startsWith("data:image/")) {
              finalUrls.push(source);
              continue;
            }

            const decoded = decodeDataUrl(source);
            const path = ownerId + "/" + String(product.id) + "/legacy-" + String(i + 1) + "." + decoded.ext;
            const { error: uploadError } = await admin.storage
              .from(BUCKET)
              .upload(path, decoded.bytes, {
                contentType: decoded.mime,
                cacheControl: "31536000",
                upsert: true,
              });

            if (uploadError) throw new Error("Transfert d'une photo impossible.");
            uploadedPaths.push(path);
            const publicResult = admin.storage.from(BUCKET).getPublicUrl(path);
            const publicUrl = publicResult.data?.publicUrl;
            if (!publicUrl) throw new Error("Lien public de photo indisponible.");
            finalUrls.push(publicUrl);
            migratedPhotos++;
          }

          if (!finalUrls.length) continue;
          const first = finalUrls[0];
          const { error: updateError } = await admin
            .from("produits")
            .update({
              photo: first,
              photo_url: first,
              image: first,
              image_url: first,
              photos: finalUrls,
              images: finalUrls,
              image_urls: finalUrls,
            })
            .eq("id", product.id);

          if (updateError) throw new Error("Mise à jour des liens de photo impossible.");
          migratedProducts++;
        } catch {
          if (uploadedPaths.length) {
            await admin.storage.from(BUCKET).remove(uploadedPaths);
          }
          errors.push("Annonce " + row.id + " : transfert non terminé, photos originales conservées.");
        }
      }
    } finally {
      if (bucketLimitRaised) {
        const { error: restoreError } = await admin.storage.updateBucket(BUCKET, {
          fileSizeLimit: ORIGINAL_BUCKET_LIMIT,
          allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
        });
        if (restoreError) {
          return reply(500, {
            success: false,
            scanned,
            migratedProducts,
            migratedPhotos,
            bucketLimitRestored: false,
            message: "La migration est partielle. La limite d'envoi doit être vérifiée dans le stockage.",
            errors,
          });
        }
      }
    }

    return reply(errors.length ? 207 : 200, {
      success: errors.length === 0,
      scanned,
      migratedProducts,
      migratedPhotos,
      bucketLimitRestored: true,
      errors,
      message: errors.length
        ? "Migration partielle : les photos non transférées ont été conservées."
        : "Migration des anciennes photos terminée. La limite normale de 5 Mo est rétablie.",
    });
  } catch {
    return reply(500, { success: false, message: "La migration n'a pas pu être terminée. Les photos sources restent conservées." });
  }
});
