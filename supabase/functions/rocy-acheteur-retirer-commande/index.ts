import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function unwrap(body: any) {
  return body?.["v1/transaction"] ?? body?.transaction ?? body;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return json({ error: "Connexion obligatoire." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const fedapaySecret = Deno.env.get("FEDAPAY_SECRET_KEY");
    const environment = (Deno.env.get("FEDAPAY_ENVIRONMENT") || "").toLowerCase();

    if (!supabaseUrl || !anonKey || !serviceKey || !fedapaySecret) {
      return json({ error: "Service momentanément indisponible." }, 503);
    }
    if (environment !== "live") {
      return json({ error: "La vérification du paiement réel est indisponible." }, 503);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    const { data: userData, error: authError } = await userClient.auth.getUser();
    if (authError || !userData.user) return json({ error: "Session invalide." }, 401);

    const body = await req.json();
    const commandeId = body?.commande_id;
    if (typeof commandeId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(commandeId)) {
      return json({ error: "Commande invalide." }, 400);
    }

    const { data: commande, error: commandeError } = await admin
      .from("commandes")
      .select("id, acheteur_id, statut, masquee_acheteur")
      .eq("id", commandeId)
      .maybeSingle();
    if (commandeError) throw commandeError;
    if (!commande || commande.acheteur_id !== userData.user.id) {
      return json({ error: "Commande introuvable ou accès refusé." }, 404);
    }
    if (commande.statut !== "en_attente_paiement") {
      return json({ error: "Cette commande a évolué et ne peut plus être retirée." }, 409);
    }
    if (commande.masquee_acheteur) {
      return json({ success: true, commande_id: commandeId, masquee: true });
    }

    const { data: transaction, error: transactionError } = await admin
      .from("transactions")
      .select("id, statut_escrow, date_paiement, fedapay_transaction_id")
      .eq("commande_id", commandeId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (transactionError) throw transactionError;
    if (!transaction || transaction.statut_escrow !== "en_attente_paiement" || transaction.date_paiement) {
      return json({ error: "Le paiement ou la commande a évolué. Le retrait est refusé par sécurité." }, 409);
    }

    // Les commandes sans transaction FedaPay distante utilisent le contrôle historique sécurisé.
    if (!transaction.fedapay_transaction_id) {
      const { data, error } = await userClient.rpc("rocy_acheteur_masquer_commande", {
        p_commande_id: commandeId,
      });
      if (error) return json({ error: error.message }, 409);
      return json(data);
    }

    const apiUrl = `https://api.fedapay.com/v1/transactions/${encodeURIComponent(String(transaction.fedapay_transaction_id))}`;
    const headers = {
      Authorization: `Bearer ${fedapaySecret}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    };

    const currentResponse = await fetch(apiUrl, { method: "GET", headers });
    if (!currentResponse.ok) {
      console.error("Impossible de vérifier la transaction FedaPay", currentResponse.status);
      return json({ error: "Le statut du paiement ne peut pas être vérifié pour le moment. Réessaie plus tard." }, 502);
    }
    const current = unwrap(await currentResponse.json());
    const currentStatus = String(current?.status || "").toLowerCase();

    if (["approved", "transferred", "refunded"].includes(currentStatus)) {
      return json({ error: "FedaPay indique que ce paiement a été effectué. La commande ne peut pas être retirée." }, 409);
    }
    if (!["pending", "canceled", "declined"].includes(currentStatus)) {
      return json({ error: "Le statut du paiement nécessite une vérification. La commande est conservée." }, 409);
    }

    if (currentStatus === "pending") {
      const cancelResponse = await fetch(apiUrl, { method: "DELETE", headers });
      if (!cancelResponse.ok) {
        console.error("Annulation FedaPay refusée", cancelResponse.status);
        return json({ error: "FedaPay n'a pas confirmé l'annulation du paiement. La commande reste dans ta liste." }, 409);
      }
      // Vérifier le résultat réel côté prestataire après la demande d'annulation.
      const verifyResponse = await fetch(apiUrl, { method: "GET", headers });
      if (verifyResponse.status === 404) {
        // La ressource n'est plus accessible après une suppression confirmée par DELETE.
      } else if (verifyResponse.ok) {
        const verified = unwrap(await verifyResponse.json());
        const verifiedStatus = String(verified?.status || "").toLowerCase();
        const deletedAt = verified?.deleted_at;
        if (!["canceled", "declined"].includes(verifiedStatus) && !deletedAt) {
          return json({ error: "FedaPay n'a pas confirmé l'annulation définitive. La commande reste visible." }, 409);
        }
      } else {
        return json({ error: "Impossible de confirmer l'annulation auprès de FedaPay. La commande reste visible." }, 502);
      }
    }

    // Cette RPC réservée au service_role verrouille et revalide la commande et l'escrow.
    const { data: result, error: maskError } = await admin.rpc(
      "rocy_acheteur_masquer_commande_apres_annulation_fedapay",
      { p_commande_id: commandeId },
    );
    if (maskError) {
      console.error("Masquage local refusé après contrôle FedaPay", maskError);
      return json({ error: "Le paiement a été annulé ou vérifié, mais la commande a évolué entre-temps. Contacte le support si elle reste affichée." }, 409);
    }
    return json(result);
  } catch (error) {
    console.error("Erreur retrait commande acheteur:", error);
    return json({ error: "Une erreur est survenue. La commande n'a pas été retirée." }, 500);
  }
});
