CREATE OR REPLACE FUNCTION public.rocy_admin_changer_abonnement(
  p_user_id uuid,
  p_action text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_fin_pro timestamptz;
BEGIN
  IF auth.uid() IS DISTINCT FROM
    '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Accès interdit';
  END IF;

  IF p_user_id IS NULL OR p_action IS NULL
     OR p_action NOT IN ('activer_pro', 'gratuit') THEN
    RAISE EXCEPTION 'Paramètres invalides';
  END IF;

  PERFORM 1
  FROM public.profils
  WHERE id = p_user_id
    AND role = 'vendeur'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil vendeur introuvable';
  END IF;

  IF p_action = 'gratuit' THEN
    UPDATE public.rocy_avantages_commerciaux
    SET statut = CASE WHEN date_debut > now() THEN 'annule' ELSE 'expire' END,
        date_fin = CASE WHEN date_debut > now() THEN date_fin ELSE LEAST(date_fin, now()) END
    WHERE vendeur_id = p_user_id
      AND type_avantage = 'pro'
      AND statut = 'actif'
      AND date_fin > now();

    UPDATE public.profils
    SET statut_pro = 'gratuit',
        abonnement = 'gratuit',
        is_pro = false,
        fin_pro = now(),
        pro_fin = now(),
        date_fin_pro = now(),
        statut = CASE WHEN statut = 'pro' THEN 'gratuit' ELSE statut END,
        type_compte = CASE WHEN type_compte = 'pro' THEN 'gratuit' ELSE type_compte END,
        statut_vendeur = CASE WHEN statut_vendeur = 'pro' THEN 'gratuit' ELSE statut_vendeur END
    WHERE id = p_user_id;

    PERFORM public.rocy_synchroniser_statut_pro_vendeur(p_user_id);

  ELSIF p_action = 'activer_pro' THEN
    SELECT max(a.date_fin)
    INTO v_fin_pro
    FROM public.rocy_avantages_commerciaux a
    WHERE a.vendeur_id = p_user_id
      AND a.type_avantage = 'pro'
      AND a.statut = 'actif'
      AND a.date_debut <= now()
      AND a.date_fin > now();

    IF v_fin_pro IS NULL THEN
      RAISE EXCEPTION 'Aucun avantage PRO actif. Utilisez une attribution PRO enregistrée.';
    END IF;

    UPDATE public.profils
    SET statut_pro = 'pro',
        abonnement = 'pro',
        is_pro = true,
        fin_pro = v_fin_pro,
        pro_fin = v_fin_pro,
        date_fin_pro = v_fin_pro,
        statut = CASE WHEN statut = 'gratuit' THEN 'pro' ELSE statut END,
        type_compte = CASE WHEN type_compte = 'gratuit' THEN 'pro' ELSE type_compte END,
        statut_vendeur = CASE WHEN statut_vendeur = 'gratuit' THEN 'pro' ELSE statut_vendeur END
    WHERE id = p_user_id;

    PERFORM public.rocy_synchroniser_statut_pro_vendeur(p_user_id);
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_admin_changer_abonnement(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_changer_abonnement(uuid,text) TO authenticated, service_role;
