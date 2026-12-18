-- ROCYINTER : l'ouverture d'un litige est un événement administratif.
-- Elle ne constitue ni un encaissement ni un mouvement de fonds.
-- Les fonds escrow et le crédit vendeur restent inchangés.

CREATE OR REPLACE FUNCTION public.rocy_ouvrir_litige(
  p_commande_id uuid,
  p_motif text,
  p_description text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
  v_acheteur_id uuid;
  v_vendeur_id uuid;
  v_transaction public.transactions%ROWTYPE;
  v_confirmation public.rocy_confirmations_reception%ROWTYPE;
  v_mouvement public.rocy_mouvements_vendeurs%ROWTYPE;
  v_litige_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification obligatoire';
  END IF;
  IF p_commande_id IS NULL THEN
    RAISE EXCEPTION 'Commande invalide';
  END IF;
  IF p_motif IS NULL OR btrim(p_motif) = '' THEN
    RAISE EXCEPTION 'Motif obligatoire';
  END IF;
  IF p_description IS NULL
     OR length(btrim(p_description)) < 10
     OR length(btrim(p_description)) > 5000 THEN
    RAISE EXCEPTION 'La description doit contenir entre 10 et 5000 caractères';
  END IF;

  SELECT c.acheteur_id,c.vendeur_id
  INTO v_acheteur_id,v_vendeur_id
  FROM public.commandes c
  WHERE c.id=p_commande_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF auth.uid() IS DISTINCT FROM v_acheteur_id THEN
    RAISE EXCEPTION 'Seul l''acheteur peut ouvrir ce litige';
  END IF;
  IF v_acheteur_id IS NULL OR v_vendeur_id IS NULL THEN
    RAISE EXCEPTION 'Identifiants acheteur ou vendeur invalides';
  END IF;

  SELECT t.* INTO v_transaction
  FROM public.transactions t
  WHERE t.commande_id=p_commande_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction associée introuvable'; END IF;
  IF v_transaction.acheteur_id IS DISTINCT FROM v_acheteur_id
     OR v_transaction.vendeur_id IS DISTINCT FROM v_vendeur_id THEN
    RAISE EXCEPTION 'Incohérence entre commande et transaction';
  END IF;
  IF v_transaction.statut_escrow IS DISTINCT FROM 'fonds_bloques'
     OR v_transaction.date_paiement IS NULL THEN
    RAISE EXCEPTION 'Les fonds ne sont pas sécurisés en escrow';
  END IF;

  SELECT * INTO v_confirmation
  FROM public.rocy_confirmations_reception
  WHERE commande_id=p_commande_id AND acheteur_id=auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vous devez d''abord confirmer la réception du colis';
  END IF;
  IF v_confirmation.created_at < now()-interval '48 hours' THEN
    RAISE EXCEPTION 'Le délai de 48 heures pour ouvrir un litige est dépassé';
  END IF;

  SELECT * INTO v_mouvement
  FROM public.rocy_mouvements_vendeurs
  WHERE transaction_id=v_transaction.id AND type_mouvement='credit_vente'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mouvement financier vendeur introuvable'; END IF;
  IF v_mouvement.statut IS DISTINCT FROM 'en_attente' THEN
    RAISE EXCEPTION 'Impossible d''ouvrir un litige : le crédit vendeur est déjà confirmé ou annulé';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.rocy_litiges
    WHERE commande_id=p_commande_id AND statut IN ('ouvert','en_examen')
  ) THEN
    RAISE EXCEPTION 'Un litige est déjà ouvert pour cette commande';
  END IF;

  INSERT INTO public.rocy_litiges(
    commande_id,transaction_id,acheteur_id,vendeur_id,motif,description,statut
  ) VALUES (
    p_commande_id,v_transaction.id,v_acheteur_id,v_vendeur_id,
    btrim(p_motif),btrim(p_description),'ouvert'
  ) RETURNING id INTO v_litige_id;

  INSERT INTO public.rocy_historique_administratif(
    acteur_id,action,resultat,details,source
  ) VALUES (
    auth.uid(),
    'litige_ouvert',
    'dossier_ouvert_fonds_maintenus_bloques',
    jsonb_build_object(
      'litige_id',v_litige_id,
      'commande_id',p_commande_id,
      'transaction_id',v_transaction.id,
      'motif',btrim(p_motif),
      'confirmation_reception_id',v_confirmation.id,
      'statut_escrow',v_transaction.statut_escrow,
      'credit_vendeur_mouvement_id',v_mouvement.id,
      'credit_vendeur_statut',v_mouvement.statut,
      'transfert_reel_effectue',false
    ),
    'rpc'
  );

  RETURN v_litige_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_ouvrir_litige(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_ouvrir_litige(uuid,text,text) TO authenticated;
