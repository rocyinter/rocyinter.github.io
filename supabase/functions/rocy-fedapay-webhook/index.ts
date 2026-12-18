import { createClient } from "npm:@supabase/supabase-js@2";
import { Webhook } from "npm:fedapay@1.2.5";
import { Buffer } from "node:buffer";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const FEDAPAY_SECRET_KEY = Deno.env.get("FEDAPAY_SECRET_KEY")!;
const FEDAPAY_WEBHOOK_SECRET = Deno.env.get("FEDAPAY_WEBHOOK_SECRET")!;
const FEDAPAY_ENVIRONMENT = (Deno.env.get("FEDAPAY_ENVIRONMENT") || "").toLowerCase();
const FEDAPAY_BASE_URL = "https://api.fedapay.com";

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

function response(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  try {
    if (req.method !== "POST") return response({ error: "Méthode non autorisée" }, 405);

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !FEDAPAY_SECRET_KEY || !FEDAPAY_WEBHOOK_SECRET) {
      console.error("Configuration secrète incomplète");
      return response({ error: "Configuration serveur incomplète" }, 500);
    }
    if (FEDAPAY_ENVIRONMENT !== "live") {
      console.error("FEDAPAY_ENVIRONMENT doit être explicitement configuré sur live");
      return response({ error: "Webhook FedaPay de production non configuré" }, 503);
    }

    const rawBody = await req.text();
    const signature = req.headers.get("X-FEDAPAY-SIGNATURE");
    if (!signature) return response({ error: "Signature absente" }, 400);

    let event: any;
    try {
      event = Webhook.constructEvent(Buffer.from(rawBody, "utf8"), signature, FEDAPAY_WEBHOOK_SECRET);
    } catch (error) {
      console.error("Signature ou notification invalide:", error);
      return response({ error: "Signature ou notification invalide" }, 400);
    }

    if (event.name !== "transaction.approved") {
      return response({ success: true, message: "Événement ignoré" });
    }

    const fedapayId = String(event.entity?.id ?? "");
    if (!fedapayId) return response({ error: "Identifiant FedaPay absent" }, 400);

    const { data: transaction, error: transactionError } = await supabase
      .from("transactions")
      .select("*")
      .eq("fedapay_transaction_id", fedapayId)
      .maybeSingle();

    if (transactionError) {
      console.error("Erreur recherche transaction:", transactionError);
      return response({ error: "Erreur lors de la recherche de transaction" }, 500);
    }

    if (!transaction) {
      // Paiement PRO ou BOOST : la table paiements est séparée
      // des transactions de commande et ne déclenche aucun mouvement escrow.
      const { data: paiement, error: paiementError } = await supabase
        .from("paiements")
        .select("*")
        .eq("reference_externe", fedapayId)
        .maybeSingle();

      if (paiementError) {
        console.error("Erreur recherche paiement avantage:", paiementError);
        return response({ error: "Erreur lors de la recherche du paiement." }, 500);
      }
      if (!paiement) {
        return response({ error: "Transaction ROCYINTER introuvable." }, 404);
      }

      const providerResponse = await fetch(
        `${FEDAPAY_BASE_URL}/v1/transactions/${encodeURIComponent(fedapayId)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${FEDAPAY_SECRET_KEY}`,
            Accept: "application/json",
          },
        },
      );
      const providerBody = await providerResponse.json();
      if (!providerResponse.ok) {
        console.error("Vérification FedaPay avantage impossible:", providerBody);
        return response({ error: "Impossible de vérifier le paiement auprès de FedaPay." }, 502);
      }

      const providerTransaction = providerBody["v1/transaction"] ?? providerBody.transaction ?? providerBody;
      if (providerTransaction.status !== "approved") {
        return response({ success: false, message: "Le paiement n'est pas approuvé par FedaPay." });
      }

      const amount = Number(paiement.montant);
      if (!Number.isSafeInteger(amount) || amount <= 0 || Number(providerTransaction.amount) !== amount) {
        return response({ error: "Montant du paiement avantage incorrect." }, 400);
      }

      const currencyValue = providerTransaction.currency;
      const currency = typeof currencyValue === "string"
        ? currencyValue
        : currencyValue?.iso ?? currencyValue?.code ?? currencyValue?.name ?? null;
      if (typeof currency !== "string" || currency.trim().toUpperCase() !== "XOF") {
        return response({ error: "Devise du paiement avantage incorrecte." }, 400);
      }

      const details = paiement.details || {};
      const type = details.rocy_type_avantage;
      if (
        (type !== "pro" && type !== "boost") ||
        String(details.fedapay_transaction_id || fedapayId) !== fedapayId
      ) {
        return response({ error: "Références du paiement avantage incohérentes." }, 400);
      }

      const metadata = providerTransaction.custom_metadata || providerTransaction.metadata || {};
      if (
        metadata.paiement_id && String(metadata.paiement_id) !== String(paiement.id)
      ) {
        return response({ error: "Référence de paiement FedaPay incohérente." }, 400);
      }
      if (metadata.type_avantage && metadata.type_avantage !== type) {
        return response({ error: "Type d'avantage FedaPay incohérent." }, 400);
      }

      const durationMonths = type === "pro" ? Number(details.rocy_duree_mois) : null;
      const productId = type === "boost" ? Number(details.rocy_produit_id) : null;
      const durationDays = type === "boost" ? Number(details.rocy_duree_jours) : null;

      if (
        (type === "pro" && (
          !Number.isInteger(durationMonths) ||
          durationMonths < 1 ||
          durationMonths > 120 ||
          amount !== 2000 * durationMonths ||
          details.rocy_produit_id !== null ||
          details.rocy_duree_jours !== null
        )) ||
        (type === "boost" && (
          !Number.isSafeInteger(productId) ||
          productId <= 0 ||
          durationDays !== 7 ||
          details.rocy_duree_mois !== null
        ))
      ) {
        return response({ error: "Paramètres du paiement avantage invalides." }, 400);
      }

      const { data: confirmation, error: confirmationError } = await supabase.rpc(
        "rocy_confirmer_paiement_avantage_fedapay",
        {
          p_paiement_id: paiement.id,
          p_fedapay_id: fedapayId,
          p_montant: amount,
          p_devise: "XOF",
          p_type_avantage: type,
          p_duree_mois: durationMonths,
          p_produit_id: productId,
          p_duree_jours: durationDays,
        },
      );

      if (confirmationError) {
        console.error("Confirmation paiement PRO/BOOST impossible:", confirmationError);
        return response({ error: "Échec de la confirmation du paiement PRO/BOOST." }, 500);
      }

      console.log("Paiement avantage FedaPay confirmé:", {
        paiement_id: paiement.id,
        fedapay_id: fedapayId,
        type,
        amount,
      });

      return response({
        success: true,
        message: type === "pro"
          ? "Paiement vérifié. L'abonnement PRO a été attribué."
          : "Paiement vérifié. Le BOOST a été attribué.",
        confirmation,
      });
    }

    const fedapayResponse = await fetch(
      `${FEDAPAY_BASE_URL}/v1/transactions/${encodeURIComponent(fedapayId)}`,
      {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${FEDAPAY_SECRET_KEY}`,
          "Accept": "application/json",
        },
      },
    );

    const providerBody = await fedapayResponse.json();
    if (!fedapayResponse.ok) {
      console.error("Erreur API FedaPay:", providerBody);
      return response({ error: "Impossible de vérifier la transaction auprès de FedaPay" }, 502);
    }

    const fedapayTransaction = providerBody["v1/transaction"] ?? providerBody.transaction ?? providerBody;
    if (fedapayTransaction.status !== "approved") {
      return response({ success: false, message: "Le paiement n'est pas approuvé par FedaPay" });
    }

    const montantFedaPay = Number(fedapayTransaction.amount);
    const montantRocyInter = Number(transaction.montant_total);
    if (!Number.isFinite(montantFedaPay) || montantFedaPay !== montantRocyInter) {
      console.error("Montant incorrect:", { montantFedaPay, montantRocyInter });
      return response({ error: "Montant du paiement incorrect" }, 400);
    }

    const deviseBrute = fedapayTransaction.currency;
    const devise = typeof deviseBrute === "string"
      ? deviseBrute
      : deviseBrute?.iso ?? deviseBrute?.code ?? deviseBrute?.name ?? null;

    if (typeof devise !== "string" || devise.trim().toUpperCase() !== "XOF") {
      console.error("Devise absente ou incorrecte:", deviseBrute);
      return response({ error: "Devise absente ou incorrecte" }, 400);
    }

    const { data: confirmation, error: confirmationError } = await supabase.rpc(
      "rocy_confirmer_paiement_fedapay",
      {
        p_transaction_id: transaction.id,
        p_fedapay_id: fedapayId,
        p_montant: montantRocyInter,
      },
    );

    if (confirmationError) {
      console.error("Erreur confirmation paiement:", confirmationError);
      return response({ error: "Échec de la confirmation du paiement" }, 500);
    }

    console.log("Paiement FedaPay confirmé:", {
      transaction_id: transaction.id,
      fedapay_id: fedapayId,
      montant: montantRocyInter,
      confirmation,
    });

    return response({
      success: true,
      message: "Paiement vérifié et confirmé. Fonds bloqués.",
      confirmation,
    });
  } catch (error) {
    console.error("Erreur webhook ROCYINTER:", error);
    return response({ error: "Erreur interne du webhook" }, 500);
  }
});
