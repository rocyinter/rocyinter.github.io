import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function extractObject(data: any) {
  return data?.["v1/transaction"] ?? data?.transaction ?? data;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return response({ error: "Méthode non autorisée." }, 405);
  }
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return response({ error: "Authentification obligatoire." }, 401);
    }
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const fedapaySecret = Deno.env.get("FEDAPAY_SECRET_KEY");
    const fedapayEnvironment = (Deno.env.get("FEDAPAY_ENVIRONMENT") || "").toLowerCase();
    if (!supabaseUrl || !anonKey || !serviceKey || !fedapaySecret) {
      return response({ error: "Configuration serveur incomplète." }, 500);
    }
    if (fedapayEnvironment !== "live") {
      return response({
        error: "Le paiement réel n'est pas configuré. Configurez FEDAPAY_ENVIRONMENT=live et les clés FedaPay de production."
      }, 503);
    }
    const fedapayBaseUrl = "https://api.fedapay.com";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });
    const { data: userData, error: authError } =
      await userClient.auth.getUser();
    if (authError || !userData.user) {
      return response({ error: "Session utilisateur invalide." }, 401);
    }
    const userId = userData.user.id;
    const body = await req.json();
    // Le paramètre source ne sert qu'au routage du retour; la confirmation reste côté webhook.
    const sourceRetour = body?.source === "app" ? "app" : "web";
    const commandeId = body?.commande_id;
    if (
      typeof commandeId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        commandeId
      )
    ) {
      return response({ error: "Identifiant de commande invalide." }, 400);
    }

    // Relire la commande depuis la base, jamais depuis le navigateur.
    const { data: commandeInitiale, error: commandeError } = await admin
      .from("commandes")
      .select("id, acheteur_id, vendeur_id, total, montant_articles, frais_service_acheteur, commission, statut, archivee_admin_at, nom_produit, montant_articles_original, devise_articles_original, frais_livraison_original, devise_livraison_original, montant_articles_xof, frais_livraison_xof, taux_articles_vers_xof, taux_livraison_vers_xof, taux_change_maj")
      .eq("id", commandeId)
      .maybeSingle();
    if (commandeError) throw commandeError;
    if (!commandeInitiale) {
      return response({ error: "Commande introuvable." }, 404);
    }
    let commande = commandeInitiale;
    if (commande.acheteur_id !== userId) {
      return response({ error: "Cette commande ne vous appartient pas." }, 403);
    }
    if (commande.archivee_admin_at) {
      return response({ error: "Cette commande a été archivée et ne peut plus être payée." }, 409);
    }
    if (commande.statut !== "en_attente_paiement") {
      return response({ error: "Cette commande n'est plus payable." }, 409);
    }

    // Conversion monétaire côté serveur : aucune valeur de change envoyée
    // par le navigateur n'est utilisée. Les taux et montants XOF sont figés.
    if (commande.montant_articles_xof == null || commande.frais_livraison_xof == null) {
      const deviseArticles = String(commande.devise_articles_original || "XOF").toUpperCase();
      const deviseLivraison = String(commande.devise_livraison_original || "XOF").toUpperCase();
      const devisesAutorisees = ["XOF", "EUR", "USD", "GBP", "NGN", "GHS"];
      if (!devisesAutorisees.includes(deviseArticles) || !devisesAutorisees.includes(deviseLivraison)) {
        return response({ error: "Devise d'annonce ou de livraison non prise en charge." }, 400);
      }
      // Compatibilité avec les commandes XOF créées par l'ancien site
      // pendant que la nouvelle interface reste sur sa branche de test.
      const originalArticles = commande.montant_articles_original == null
        ? Number(commande.montant_articles)
        : Number(commande.montant_articles_original);
      const originalLivraison = Number(commande.frais_livraison_original || 0);
      if (!Number.isFinite(originalArticles) || originalArticles <= 0 ||
          !Number.isFinite(originalLivraison) || originalLivraison < 0) {
        return response({ error: "Montants originaux de la commande invalides." }, 400);
      }
      let ratesBody: any = null;
      let tauxDate = 0;
      let tauxSource = "live";
      try {
        const ratesResponse = await fetch("https://open.er-api.com/v6/latest/XOF", {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!ratesResponse.ok) throw new Error("Service de taux de change indisponible.");
        const liveBody = await ratesResponse.json();
        const liveDate = Number(liveBody?.time_last_update_unix) * 1000;
        const liveAge = Date.now() - liveDate;
        const required = ["EUR", "USD", "GBP", "NGN", "GHS"];
        const valid = liveBody?.result === "success" &&
          liveBody?.base_code === "XOF" &&
          Number.isFinite(liveDate) && liveAge >= -300000 &&
          liveAge <= 36 * 60 * 60 * 1000 &&
          required.every((code) => Number.isFinite(Number(liveBody?.rates?.[code])) && Number(liveBody.rates[code]) > 0);
        if (!valid) throw new Error("Réponse de taux invalide ou trop ancienne.");
        ratesBody = liveBody;
        tauxDate = liveDate;
        const { error: cacheWriteError } = await admin.from("rocy_taux_change_cache").upsert({
          base_code: "XOF",
          rates: liveBody.rates,
          provider_updated_at: new Date(liveDate).toISOString(),
          fetched_at: new Date().toISOString(),
          provider: "ExchangeRate-API",
        }, { onConflict: "base_code" });
        if (cacheWriteError) console.error("Échec écriture cache des taux:", cacheWriteError);
      } catch (liveError) {
        console.warn("API de change indisponible, lecture du cache serveur:", liveError);
        const { data: cached, error: cacheReadError } = await admin
          .from("rocy_taux_change_cache")
          .select("rates, provider_updated_at")
          .eq("base_code", "XOF")
          .maybeSingle();
        if (cacheReadError) throw cacheReadError;
        const cachedDate = cached?.provider_updated_at ? new Date(cached.provider_updated_at).getTime() : 0;
        const cachedAge = Date.now() - cachedDate;
        const required = ["EUR", "USD", "GBP", "NGN", "GHS"];
        const validCache = cached?.rates && Number.isFinite(cachedDate) &&
          cachedAge >= -300000 && cachedAge <= 36 * 60 * 60 * 1000 &&
          required.every((code) => Number.isFinite(Number(cached.rates?.[code])) && Number(cached.rates[code]) > 0);
        if (!validCache) {
          return response({ error: "Les taux de change sont temporairement indisponibles. Réessayez plus tard." }, 503);
        }
        ratesBody = { rates: cached.rates, base_code: "XOF" };
        tauxDate = cachedDate;
        tauxSource = "cache_serveur";
      }
      const tauxVersXof = (devise: string) => {
        if (devise === "XOF") return 1;
        const parXof = Number(ratesBody?.rates?.[devise]);
        if (!Number.isFinite(parXof) || parXof <= 0) throw new Error("Taux de change manquant pour " + devise);
        return 1 / parXof;
      };
      const tauxArticles = tauxVersXof(deviseArticles);
      const tauxLivraison = tauxVersXof(deviseLivraison);
      const articlesXof = Math.round(originalArticles * tauxArticles);
      const livraisonXof = Math.round(originalLivraison * tauxLivraison);
      const { data: conversion, error: conversionError } = await admin.rpc(
        "rocy_finaliser_conversion_commande",
        {
          p_commande_id: commandeId,
          p_montant_articles_xof: articlesXof,
          p_frais_livraison_xof: livraisonXof,
          p_taux_articles_vers_xof: tauxArticles,
          p_taux_livraison_vers_xof: tauxLivraison,
          p_taux_change_maj: new Date(tauxDate).toISOString(),
        }
      );
      if (conversionError) throw conversionError;
      if (!conversion?.success) throw new Error("La conversion de la commande n'a pas été confirmée.");
      const { data: commandeActualisee, error: actualisationError } = await admin
        .from("commandes")
        .select("id, acheteur_id, vendeur_id, total, montant_articles, frais_service_acheteur, commission, statut, nom_produit, montant_articles_original, devise_articles_original, frais_livraison_original, devise_livraison_original, montant_articles_xof, frais_livraison_xof, taux_articles_vers_xof, taux_livraison_vers_xof, taux_change_maj")
        .eq("id", commandeId)
        .single();
      if (actualisationError) throw actualisationError;
      commande = commandeActualisee;
    }

    const montant = Number(commande.total);
    const fraisService = Number(commande.frais_service_acheteur || 0);
    const fraisLivraison = Number(commande.frais_livraison_xof || 0);
    const montantArticles = commande.montant_articles == null
      ? montant - fraisService - fraisLivraison
      : Number(commande.montant_articles);
    const commission = Number(commande.commission);
    if (
      !Number.isSafeInteger(montant) ||
      !Number.isSafeInteger(montantArticles) ||
      !Number.isSafeInteger(fraisService) ||
      !Number.isSafeInteger(fraisLivraison) ||
      montantArticles <= 0 ||
      fraisService < 0 ||
      fraisLivraison < 0 ||
      montantArticles + fraisService + fraisLivraison !== montant ||
      !Number.isFinite(commission) ||
      commission < 0 ||
      commission > montantArticles
    ) {
      return response({ error: "Montant de commande invalide." }, 400);
    }
    const taux = montantArticles <= 500000 ? 8.5 : montantArticles <= 2000000 ? 7.5 : 6.5;

    // Informations du client récupérées depuis son profil.
    const { data: profil, error: profilError } = await admin
      .from("profils")
      .select("nom_complet, nom, email")
      .eq("id", userId)
      .maybeSingle();
    if (profilError) throw profilError;

    const nomClient = profil?.nom_complet || profil?.nom || "Acheteur";
    const morceauxNom = nomClient.trim().split(/\s+/);
    const firstname = morceauxNom.shift() || "Acheteur";
    const lastname = morceauxNom.join(" ") || firstname;

    // La RPC de création de commande crée déjà cette transaction locale.
    // La recherche par commande_id réutilise donc la transaction existante.
    const { data: existante, error: existanteError } = await admin
      .from("transactions")
      .select("id, fedapay_transaction_id, fedapay_checkout_url, montant_total")
      .eq("commande_id", commandeId)
      .maybeSingle();
    if (existanteError) throw existanteError;

    let transactionLocale = existante;
    if (transactionLocale) {
      if (Number(transactionLocale.montant_total) !== montant) {
        return response({
          error: "Le montant de la transaction ne correspond plus à la commande.",
        }, 400);
      }
      if (transactionLocale.fedapay_checkout_url) {
        let ancienneUrl: URL;
        try {
          ancienneUrl = new URL(transactionLocale.fedapay_checkout_url);
        } catch {
          return response({ error: "Ancien lien FedaPay invalide. Vérification administrative nécessaire." }, 409);
        }
        if (ancienneUrl.protocol !== "https:" || ancienneUrl.hostname.toLowerCase() !== "process.fedapay.com") {
          return response({
            error: "Cette commande possède un ancien lien de test ou un lien non-production. Vérification administrative nécessaire avant toute nouvelle tentative."
          }, 409);
        }
        return response({
          success: true,
          checkout_url: transactionLocale.fedapay_checkout_url,
          reused: true,
        });
      }
      if (transactionLocale.fedapay_transaction_id) {
        return response({
          error: "Une ancienne transaction FedaPay existe sans lien de production vérifiable. Vérification administrative nécessaire."
        }, 409);
      }
    } else {
      // Secours pour les anciennes commandes sans transaction locale.
      // La colonne correcte du schéma est statut_escrow (pas statut).
      const { data: nouvelle, error: insertError } = await admin
        .from("transactions")
        .insert({
          commande_id: commandeId,
          acheteur_id: userId,
          vendeur_id: commande.vendeur_id,
          montant_total: montant,
          montant_articles: montantArticles,
          frais_service_acheteur: fraisService,
          commission_taux: taux,
          commission_montant: Math.round(commission),
          vendeur_recoit: montantArticles - Math.round(commission) + Number(commande.frais_livraison_xof || 0),
          montant_articles_original: commande.montant_articles_original,
          devise_articles_original: commande.devise_articles_original,
          frais_livraison_original: commande.frais_livraison_original,
          devise_livraison_original: commande.devise_livraison_original,
          montant_articles_xof: commande.montant_articles_xof,
          frais_livraison_xof: commande.frais_livraison_xof,
          taux_articles_vers_xof: commande.taux_articles_vers_xof,
          taux_livraison_vers_xof: commande.taux_livraison_vers_xof,
          taux_change_maj: commande.taux_change_maj,
          statut_escrow: "en_attente_paiement",
        })
        .select("id, fedapay_transaction_id, fedapay_checkout_url, montant_total")
        .single();
      if (insertError) {
        // Une autre requête a simultanément réservé cette commande.
        if (insertError.code === "23505") {
          return response({
            error: "Un paiement est déjà en cours pour cette commande. Réessayez dans quelques instants.",
          }, 409);
        }
        throw insertError;
      }
      transactionLocale = nouvelle;
    }

    // Réserver atomiquement la création chez FedaPay pour éviter
    // que deux requêtes simultanées créent deux paiements.
    const creationToken = crypto.randomUUID();
    const { data: reservation, error: reservationError } = await admin.rpc(
      "rocy_reserver_creation_fedapay",
      {
        p_transaction_id: transactionLocale.id,
        p_token: creationToken,
      }
    );
    if (reservationError) throw reservationError;
    if (!reservation?.success) {
      return response({
        error: reservation?.message || "Impossible de réserver la création du paiement.",
      }, reservation?.status === "occupe" ? 409 : 400);
    }
    if (reservation.status === "occupe") {
      return response({
        error: reservation.message || "Une création de paiement est déjà en cours.",
      }, 409);
    }

    let fedapayId = reservation.status === "existant"
      ? String(reservation.fedapay_id || "")
      : transactionLocale.fedapay_transaction_id;

    // Créer la transaction chez FedaPay uniquement si aucun identifiant
    // n'a déjà été enregistré.
    if (!fedapayId) {
      const createResponse = await fetch(
        `${fedapayBaseUrl}/v1/transactions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${fedapaySecret}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            description: `ROCYINTER - Commande ${commandeId}`,
            callback_url: `https://rocyinter.com/fedapay-retour.html?commande_id=${encodeURIComponent(commandeId)}&source=${encodeURIComponent(sourceRetour)}`,
            amount: montant,
            currency: { iso: "XOF" },
            custom_metadata: {
              commande_id: commandeId,
              transaction_locale_id: transactionLocale.id,
            },
            customer: {
              email: profil?.email || userData.user.email,
              firstname,
              lastname,
            },
          }),
        }
      );
      const fedapayData = await createResponse.json();
      if (!createResponse.ok) {
        // Une erreur HTTP ne prouve pas toujours que FedaPay n'a rien créé
        // (notamment en cas de délai ou d'erreur serveur). Garder le verrou
        // évite une deuxième création tant qu'une vérification n'a pas eu lieu.
        console.error("Erreur création FedaPay; verrou conservé:", {
          status: createResponse.status,
          data: fedapayData,
          transactionLocaleId: transactionLocale.id,
        });
        return response({
          error: "FedaPay n'a pas confirmé la création. Le verrou est conservé pour éviter un paiement en double; une vérification est nécessaire avant toute nouvelle tentative.",
          details:
            fedapayData?.message ||
            fedapayData?.data?.message ||
            "Réponse incertaine du prestataire.",
        }, 502);
      }

      const fedapayTransaction = extractObject(fedapayData);
      fedapayId = String(fedapayTransaction?.id || "");
      if (!fedapayId) {
        // FedaPay a répondu, mais sans identifiant exploitable: impossible
        // d'affirmer qu'aucune transaction distante n'a été créée.
        // Ne jamais libérer le verrou automatiquement dans ce cas.
        console.error("Réponse FedaPay sans identifiant; verrou conservé:", {
          data: fedapayData,
          transactionLocaleId: transactionLocale.id,
        });
        return response({
          error: "FedaPay n'a pas retourné d'identifiant exploitable. Le verrou est conservé pour éviter un paiement en double; une vérification est nécessaire.",
        }, 502);
      }

      // Enregistrer l'identifiant seulement si cette requête détient encore
      // le verrou. Le verrou est libéré dans la même mise à jour.
      const { data: savedId, error: updateIdError } = await admin
        .from("transactions")
        .update({
          fedapay_transaction_id: fedapayId,
          fedapay_creation_token: null,
          fedapay_creation_started_at: null,
        })
        .eq("id", transactionLocale.id)
        .eq("fedapay_creation_token", creationToken)
        .is("fedapay_transaction_id", null)
        .select("id")
        .maybeSingle();
      if (updateIdError) throw updateIdError;
      if (!savedId) {
        console.error("Verrou FedaPay perdu après création distante", {
          transactionLocaleId: transactionLocale.id,
          fedapayId,
        });
        return response({
          error: "Le paiement a été créé chez FedaPay, mais son enregistrement local doit être vérifié par l'administration.",
        }, 409);
      }
    }

    // Générer le lien de paiement.
    const tokenResponse = await fetch(
      `${fedapayBaseUrl}/v1/transactions/${encodeURIComponent(fedapayId)}/token`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${fedapaySecret}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      }
    );
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok) {
      console.error("Erreur génération lien FedaPay:", tokenData);
      return response({ error: "Impossible de générer le lien de paiement." }, 502);
    }

    const tokenObject = extractObject(tokenData);
    const checkoutUrl = tokenObject?.url;
    if (typeof checkoutUrl !== "string" || !checkoutUrl.startsWith("https://")) {
      return response({
        error: "FedaPay n'a pas retourné un lien de paiement valide.",
      }, 502);
    }

    const { error: saveError } = await admin
      .from("transactions")
      .update({ fedapay_checkout_url: checkoutUrl })
      .eq("id", transactionLocale.id);
    if (saveError) throw saveError;

    return response({
      success: true,
      checkout_url: checkoutUrl,
      fedapay_transaction_id: fedapayId,
    });
  } catch (error) {
    console.error("Erreur rocy-creer-paiement:", error);
    return response({
      error: "Une erreur interne est survenue lors de la préparation du paiement.",
    }, 500);
  }
});
