CREATE OR REPLACE FUNCTION public.rocy_admin_confirmer_paiement_fedapay_manuellement(
  p_transaction_id uuid,
  p_fedapay_id text,
  p_montant bigint,
  p_reference_verification text,
  p_attestation_approved boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_transaction public.transactions%ROWTYPE;
  v_commande public.commandes%ROWTYPE;
  v_result jsonb;
  v_journal_updated integer := 0;
BEGIN
  IF v_user_id IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Action réservée à l’administrateur principal.';
  END IF;
  IF p_transaction_id IS NULL OR p_fedapay_id IS NULL OR btrim(p_fedapay_id) = ''
     OR p_montant IS NULL OR p_montant <= 0 OR p_attestation_approved IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Vérification FedaPay incomplète.';
  END IF;
  IF p_reference_verification IS NULL OR length(btrim(p_reference_verification)) < 10
     OR length(btrim(p_reference_verification)) > 500 THEN
    RAISE EXCEPTION 'La référence ou note de vérification doit contenir entre 10 et 500 caractères.';
  END IF;

  SELECT * INTO v_transaction FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction ROCYINTER introuvable.'; END IF;
  IF v_transaction.fedapay_transaction_id IS DISTINCT FROM btrim(p_fedapay_id) THEN
    RAISE EXCEPTION 'Identifiant FedaPay incorrect.';
  END IF;
  IF v_transaction.montant_total IS DISTINCT FROM p_montant THEN
    RAISE EXCEPTION 'Le montant vérifié ne correspond pas au montant attendu par ROCYINTER.';
  END IF;
  IF v_transaction.commande_id IS NULL THEN RAISE EXCEPTION 'Commande associée introuvable.'; END IF;

  SELECT * INTO v_commande FROM public.commandes WHERE id = v_transaction.commande_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande associée introuvable.'; END IF;
  IF v_commande.archivee_admin_at IS NOT NULL THEN RAISE EXCEPTION 'Commande archivée : confirmation refusée.'; END IF;

  IF v_transaction.statut_escrow = 'fonds_bloques' AND v_commande.statut = 'paiement_confirme' THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true,
      'message', 'Paiement déjà confirmé. Aucun mouvement supplémentaire créé.');
  END IF;
  IF v_transaction.statut_escrow IS DISTINCT FROM 'en_attente_paiement'
     OR v_commande.statut IS DISTINCT FROM 'en_attente_paiement' THEN
    RAISE EXCEPTION 'Statuts incompatibles : aucune confirmation manuelle possible.';
  END IF;

  v_result := public.rocy_confirmer_paiement_fedapay(p_transaction_id, btrim(p_fedapay_id), p_montant);
  IF COALESCE((v_result->>'success')::boolean, false) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Le traitement financier commun n’a pas confirmé le paiement.';
  END IF;

  -- La fonction commune a déjà créé le journal avec cette référence FedaPay.
  -- Mettre à jour cette entrée évite de violer l'unicité de la référence.
  UPDATE public.rocy_journal_financier
     SET acteur_id = v_user_id,
         action = 'paiement_fedapay_confirme_manuellement',
         details = COALESCE(details, '{}'::jsonb) || jsonb_build_object(
           'acteur', 'administrateur_principal',
           'origine', 'confirmation_manuelle_admin',
           'prestataire', 'FedaPay',
           'fedapay_transaction_id', btrim(p_fedapay_id),
           'statut_fedapay_atteste', 'approved',
           'reference_verification', btrim(p_reference_verification),
           'fonds_bloques', true,
           'transfert_reel_effectue', false,
           'fonction_commune', 'rocy_confirmer_paiement_fedapay'
         )
   WHERE transaction_id = v_transaction.id
     AND action = 'paiement_fedapay_confirme'
     AND details->>'fedapay_transaction_id' = btrim(p_fedapay_id);
  GET DIAGNOSTICS v_journal_updated = ROW_COUNT;
  IF v_journal_updated <> 1 THEN
    RAISE EXCEPTION 'Journal financier commun introuvable ou ambigu : confirmation annulée.';
  END IF;

  RETURN jsonb_build_object('success', true, 'idempotent', false,
    'message', 'Paiement confirmé manuellement, fonds bloqués et journal administratif enregistré.');
END;
$function$;
