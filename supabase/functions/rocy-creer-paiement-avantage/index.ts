import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function extractObject(data: any) {
  return data?.["v1/transaction"] ?? data?.transaction ?? data;
}

function checkoutUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.toLowerCase() === "process.fedapay.com"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

async function createCheckoutLink(fedapayId: string, secret: string) {
  const tokenResponse = await fetch(
    `https://api.fedapay.com/v1/transactions/${encodeURIComponent(fedapayId)}/token`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    },
  );
  const tokenData = await tokenResponse.json();
  if (!tokenResponse.ok) {
    console.error("Erreur création lien avantage FedaPay:", tokenData);
    throw new Error("Impossible de générer le lien de paiement.");
  }
  const url = checkoutUrl(extractObject(tokenData)?.url);
  if (!url) throw new Error("Lien de paiement FedaPay invalide.");
  return url;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") return response({ error: "Méthode non autorisée." }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return response({ error: "Connexion obligatoire." }, 401);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const fedapaySecret = Deno.env.get("FEDAPAY_SECRET_KEY");
    const environment = (Deno.env.get("FEDAPAY_ENVIRONMENT") || "").toLowerCase();

    if (!url || !anonKey || !serviceKey || !fedapaySecret) {
      return response({ error: "Configuration serveur incomplète." }, 503);
    }
    if (environment !== "live") {
      return response({
        error: "Les paiements PRO et BOOST nécessitent les clés FedaPay de production.",
      }, 503);
    }

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) {
      return response({ error: "Session utilisateur invalide." }, 401);
    }
    const user = authData.user;
    const body = await req.json();
    const type = body?.type_avantage;

    if (type !== "pro" && type !== "boost") {
      return response({ error: "Type de paiement invalide." }, 400);
    }

    const { data: profile, error: profileError } = await admin
      .from("profils")
      .select("id,nom,nom_complet,email,telephone,role,compte_bloque")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile || profile.compte_bloque === true || profile.role !== "vendeur") {
      return response({ error: "Compte vendeur non autorisé pour cet achat." }, 403);
    }

    let productId: number | null = null;
    let productName = "";
    if (type === "boost") {
      productId = Number(body?.produit_id);
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        return response({ error: "Produit à booster invalide." }, 400);
      }
      const { data: product, error: productError } = await admin
        .from("produits")
        .select("id,nom,statut,vendeur_id,user_id")
        .eq("id", productId)
        .maybeSingle();
      if (productError) throw productError;
      if (
        !product ||
        (product.vendeur_id !== user.id && product.user_id !== user.id) ||
        product.statut !== "en_ligne"
      ) {
        return response({ error: "Produit introuvable ou non autorisé." }, 403);
      }
      productName = String(product.nom || "Produit");
    }

    const requestedMonths = type === "pro" ? Number(body?.duree_mois) : null;
    if (type === "pro" && (!Number.isInteger(requestedMonths) || requestedMonths < 1 || requestedMonths > 120)) {
      return response({ error: "Choisis une durée PRO comprise entre 1 et 120 mois." }, 400);
    }

    const durationMonths = type === "pro" ? requestedMonths : null;
    const amount = type === "pro" ? 2000 * durationMonths : 500;
    const durationDays = type === "boost" ? 7 : null;

    // Une seule création non terminée par vendeur et avantage.
    let pendingQuery = admin
      .from("paiements")
      .select("id,montant,reference_externe,details,statut,statut_verification")
      .eq("vendeur_uuid", user.id)
      .eq("type", type)
      .eq("statut_verification", "en_attente")
      .contains("details", { rocy_type_avantage: type })
      .order("created_at", { ascending: false })
      .limit(1);

    if (type === "boost") {
      pendingQuery = pendingQuery.eq("produit_id", String(productId));
    } else {
      pendingQuery = pendingQuery.is("produit_id", null);
    }

    const { data: pendingRows, error: pendingError } = await pendingQuery;
    if (pendingError) throw pendingError;
    const pending = pendingRows?.[0] || null;

    if (pending) {
      const details = pending.details || {};
      const pendingMonths = Number(details.rocy_duree_mois);
      if (
        type === "pro" &&
        (pendingMonths !== durationMonths || Number(pending.montant) !== amount)
      ) {
        return response({
          error: "Un paiement PRO d'une autre durée est déjà en attente. Termine-le ou demande sa vérification à l'administration avant d'en créer un nouveau.",
        }, 409);
      }
      const existingId = String(details.fedapay_transaction_id || "");
      const existingUrl = checkoutUrl(details.fedapay_checkout_url);
      if (existingId && existingUrl) {
        return response({ success: true, checkout_url: existingUrl, reused: true });
      }
      if (!existingId) {
        return response({
          error: "Une création de paiement précédente doit être vérifiée avant toute nouvelle tentative.",
        }, 409);
      }

      const link = await createCheckoutLink(existingId, fedapaySecret);
      const nextDetails = { ...details, fedapay_checkout_url: link };
      const { error: saveLinkError } = await admin
        .from("paiements")
        .update({ details: nextDetails })
        .eq("id", pending.id);
      if (saveLinkError) throw saveLinkError;
      return response({ success: true, checkout_url: link, reused: true });
    }

    const reservation = `ROCY-AVANTAGE-${crypto.randomUUID()}`;
    const details = {
      rocy_type_avantage: type,
      rocy_duree_mois: durationMonths,
      rocy_produit_id: productId,
      rocy_duree_jours: durationDays,
      rocy_creation_reservee_le: new Date().toISOString(),
    };

    const { data: payment, error: insertError } = await admin
      .from("paiements")
      .insert({
        vendeur_id: user.id,
        vendeur_uuid: user.id,
        email_vendeur: profile.email || user.email || null,
        type,
        produit_id: productId === null ? null : String(productId),
        montant: amount,
        moyen: "FedaPay",
        numero: profile.telephone || null,
        statut: "en_attente",
        statut_verification: "en_attente",
        reference_externe: reservation,
        details,
      })
      .select("id")
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        return response({
          error: "Un paiement de ce type est déjà en cours. Vérification nécessaire avant une nouvelle tentative.",
        }, 409);
      }
      throw insertError;
    }

    const name = String(profile.nom_complet || profile.nom || "Vendeur").trim();
    const parts = name.split(/\s+/);
    const firstname = parts.shift() || "Vendeur";
    const lastname = parts.join(" ") || firstname;
    const customerEmail = profile.email || user.email || undefined;

    const createResponse = await fetch("https://api.fedapay.com/v1/transactions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${fedapaySecret}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        description: type === "pro"
          ? `ROCYINTER - Abonnement PRO ${durationMonths} mois`
          : `ROCYINTER - BOOST 7 jours - ${productName}`,
        amount,
        currency: { iso: "XOF" },
        custom_metadata: {
          paiement_id: payment.id,
          type_avantage: type,
          vendeur_id: user.id,
          produit_id: productId,
        },
        customer: {
          ...(customerEmail ? { email: customerEmail } : {}),
          firstname,
          lastname,
        },
      }),
    });

    const providerBody = await createResponse.json();
    if (!createResponse.ok) {
      console.error("Création avantage FedaPay non confirmée:", {
        status: createResponse.status,
        paiement_id: payment.id,
      });
      return response({
        error: "FedaPay n'a pas confirmé la création. La réservation est conservée pour éviter un paiement en double; une vérification est nécessaire.",
      }, 502);
    }

    const fedapayId = String(extractObject(providerBody)?.id || "");
    if (!fedapayId) {
      return response({
        error: "FedaPay n'a pas retourné d'identifiant. La réservation est conservée pour vérification.",
      }, 502);
    }

    const detailsWithId = { ...details, fedapay_transaction_id: fedapayId };
    const { error: saveIdError } = await admin
      .from("paiements")
      .update({
        reference_externe: fedapayId,
        details: detailsWithId,
      })
      .eq("id", payment.id)
      .eq("reference_externe", reservation);
    if (saveIdError) {
      console.error("Enregistrement identifiant FedaPay impossible:", {
        paiement_id: payment.id,
        fedapay_id: fedapayId,
      });
      return response({
        error: "La transaction distante existe, mais son rattachement local doit être vérifié par l'administration.",
      }, 409);
    }

    const link = await createCheckoutLink(fedapayId, fedapaySecret);
    const { error: saveLinkError } = await admin
      .from("paiements")
      .update({ details: { ...detailsWithId, fedapay_checkout_url: link } })
      .eq("id", payment.id);
    if (saveLinkError) throw saveLinkError;

    return response({ success: true, checkout_url: link, paiement_id: payment.id });
  } catch (error) {
    console.error("Erreur création paiement avantage ROCYINTER:", error);
    return response({ error: "Impossible de préparer ce paiement pour le moment." }, 500);
  }
});
