-- Confirmation manuelle FedaPay réservée à l'administrateur principal.
-- Le webhook existant continue d'utiliser rocy_confirmer_paiement_fedapay().
-- Ces RPC ne constituent qu'une voie administrative complémentaire.

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_paiements_fedapay_en_attente()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_user_id IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Accès réservé à l’administrateur principal.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'transaction_id', t.id,
        'commande_id', c.id,
        'numero_commande', left(c.id::text, 8),
        'fedapay_transaction_id', t.fedapay_transaction_id,
        'montant_total', t.montant_total,
        'statut_escrow', t.statut_escrow,
        'statut_commande', c.statut,
        'nom_produit', c.nom_produit,
        'nom_acheteur', c.nom_acheteur,
        'email_acheteur', c.email_acheteur,
        'nom_vendeur', c.nom_vendeur,
        'created_at', t.created_at,
        'commande_created_at', c.created_at
      )
      ORDER BY t.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM public.transactions t
  JOIN public.commandes c ON c.id = t.commande_id
  WHERE t.statut_escrow = 'en_attente_paiement'
    AND c.statut = 'en_attente_paiement'
    AND c.archivee_admin_at IS NULL
    AND NULLIF(btrim(t.fedapay_transaction_id), '') IS NOT NULL;

  RETURN v_result;
END;
$function$;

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
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_transaction public.transactions%ROWTYPE;
  v_commande public.commandes%ROWTYPE;
  v_result jsonb;
  v_deja_confirme boolean := false;
BEGIN
  -- Contrôle d'identité strict côté serveur : aucune permission collaborateur
  -- ne peut accorder ce droit, même avec paiements.verifier.
  IF v_user_id IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Action réservée à l’administrateur principal.';
  END IF;

  IF p_transaction_id IS NULL
     OR p_fedapay_id IS NULL
     OR btrim(p_fedapay_id) = ''
     OR p_montant IS NULL
     OR p_montant <= 0
     OR p_attestation_approved IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Vérification FedaPay incomplète.';
  END IF;

  IF p_reference_verification IS NULL
     OR length(btrim(p_reference_verification)) < 10
     OR length(btrim(p_reference_verification)) > 500 THEN
    RAISE EXCEPTION 'La référence ou note de vérification doit contenir entre 10 et 500 caractères.';
  END IF;

  SELECT *
    INTO v_transaction
    FROM public.transactions
   WHERE id = p_transaction_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction ROCYINTER introuvable.';
  END IF;

  IF v_transaction.fedapay_transaction_id IS DISTINCT FROM btrim(p_fedapay_id) THEN
    RAISE EXCEPTION 'Identifiant FedaPay incorrect.';
  END IF;

  IF v_transaction.montant_total IS DISTINCT FROM p_montant THEN
    RAISE EXCEPTION 'Le montant vérifié ne correspond pas au montant attendu par ROCYINTER.';
  END IF;

  IF v_transaction.commande_id IS NULL THEN
    RAISE EXCEPTION 'Commande associée introuvable.';
  END IF;

  SELECT *
    INTO v_commande
    FROM public.commandes
   WHERE id = v_transaction.commande_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Commande associée introuvable.';
  END IF;

  IF v_commande.archivee_admin_at IS NOT NULL THEN
    RAISE EXCEPTION 'Commande archivée : confirmation refusée.';
  END IF;

  IF v_transaction.statut_escrow = 'fonds_bloques'
     AND v_commande.statut = 'paiement_confirme' THEN
    RETURN jsonb_build_object(
      'success', true,
      'idempotent', true,
      'message', 'Paiement déjà confirmé. Aucun mouvement supplémentaire créé.'
    );
  END IF;

  IF v_transaction.statut_escrow IS DISTINCT FROM 'en_attente_paiement'
     OR v_commande.statut IS DISTINCT FROM 'en_attente_paiement' THEN
    RAISE EXCEPTION 'Statuts incompatibles : aucune confirmation manuelle possible.';
  END IF;

  -- Réutilise le traitement financier existant (escrow, journal et crédit vendeur).
  -- La RPC existante est volontairement réservée au service_role; cet appel
  -- s'effectue depuis cette fonction SECURITY DEFINER après contrôle d'identité.
  v_result := public.rocy_confirmer_paiement_fedapay(
    p_transaction_id,
    btrim(p_fedapay_id),
    p_montant
  );

  IF COALESCE((v_result->>'success')::boolean, false) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Le traitement financier commun n’a pas confirmé le paiement.';
  END IF;

  -- Trace distincte et nominative de l'action administrative manuelle.
  INSERT INTO public.rocy_journal_financier (
    acteur_id,
    commande_id,
    transaction_id,
    action,
    montant,
    statut_commande_avant,
    statut_commande_apres,
    statut_escrow_avant,
    statut_escrow_apres,
    resultat,
    details
  )
  VALUES (
    v_user_id,
    v_commande.id,
    v_transaction.id,
    'paiement_fedapay_confirme_manuellement',
    v_transaction.montant_total,
    v_commande.statut,
    'paiement_confirme',
    v_transaction.statut_escrow,
    'fonds_bloques',
    'confirme',
    jsonb_build_object(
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
  );

  RETURN jsonb_build_object(
    'success', true,
    'idempotent', false,
    'message', 'Paiement confirmé manuellement, fonds bloqués et journal administratif enregistré.'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_admin_lister_paiements_fedapay_en_attente() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_admin_confirmer_paiement_fedapay_manuellement(uuid, text, bigint, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_paiements_fedapay_en_attente() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_admin_confirmer_paiement_fedapay_manuellement(uuid, text, bigint, text, boolean) TO authenticated;
