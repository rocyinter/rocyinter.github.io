CREATE OR REPLACE FUNCTION public.rocy_vendeur_lister_releves()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_role text;
  v_entrees jsonb;
  v_demandes jsonb;
  v_retraits jsonb;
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

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'commande_id', m.commande_id,
    'type_mouvement', m.type_mouvement,
    'montant', m.montant,
    'reference', m.reference_externe,
    'statut', m.statut,
    'date', m.created_at,
    'date_confirmation', m.confirme_at
  ) ORDER BY m.created_at DESC), '[]'::jsonb)
  INTO v_entrees
  FROM public.rocy_mouvements_vendeurs m
  WHERE m.vendeur_id = v_user_id
    AND m.type_mouvement IN ('credit_vente', 'annulation_credit');

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'montant', r.montant,
    'devise', COALESCE(r.devise, 'XOF'),
    'methode', r.methode,
    'statut', r.statut,
    'date_demande', r.created_at,
    'reference', r.reference_paiement_manuel,
    'date_paiement', r.date_paiement,
    'confirmation_vendeur', r.confirmation_vendeur_statut
  ) ORDER BY r.created_at DESC), '[]'::jsonb)
  INTO v_demandes
  FROM public.retraits r
  WHERE r.vendeur_id = v_user_id OR r.user_id = v_user_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'montant', r.montant,
    'devise', COALESCE(r.devise, 'XOF'),
    'methode', COALESCE(r.moyen_paiement_effectif, r.methode),
    'statut', r.statut,
    'date_demande', r.created_at,
    'reference', COALESCE(r.reference_paiement, r.reference_paiement_manuel),
    'date_paiement', r.date_paiement
  ) ORDER BY r.date_paiement DESC NULLS LAST), '[]'::jsonb)
  INTO v_retraits
  FROM public.retraits r
  WHERE (r.vendeur_id = v_user_id OR r.user_id = v_user_id)
    AND (r.statut = 'paye' OR r.date_paiement IS NOT NULL);

  RETURN jsonb_build_object(
    'entrees', v_entrees,
    'demandes_retrait', v_demandes,
    'retraits', v_retraits,
    'devise', 'XOF'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_vendeur_lister_releves() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_lister_releves() TO authenticated;
