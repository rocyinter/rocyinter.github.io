CREATE OR REPLACE FUNCTION public.rocy_vendeur_resume_solde()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_role text;
  v_disponible numeric := 0;
  v_attente numeric := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Connexion obligatoire.';
  END IF;

  SELECT role INTO v_role
  FROM public.profils
  WHERE id = v_user_id;

  IF v_role IS DISTINCT FROM 'vendeur' THEN
    RAISE EXCEPTION 'Accès réservé au vendeur.';
  END IF;

  SELECT
    COALESCE(SUM(montant) FILTER (
      WHERE type_mouvement = 'credit_vente' AND statut = 'confirme'
    ), 0)
    - COALESCE(SUM(montant) FILTER (
      WHERE type_mouvement = 'debit_retrait' AND statut IN ('en_attente', 'confirme')
    ), 0)
    - COALESCE(SUM(montant) FILTER (
      WHERE type_mouvement = 'annulation_credit' AND statut = 'confirme'
    ), 0),
    COALESCE(SUM(montant) FILTER (
      WHERE type_mouvement = 'credit_vente' AND statut = 'en_attente'
    ), 0)
  INTO v_disponible, v_attente
  FROM public.rocy_mouvements_vendeurs
  WHERE vendeur_id = v_user_id;

  RETURN jsonb_build_object(
    'solde_disponible', GREATEST(v_disponible, 0),
    'montant_en_attente', GREATEST(v_attente, 0),
    'devise', 'XOF'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_vendeur_resume_solde() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_resume_solde() TO authenticated;
