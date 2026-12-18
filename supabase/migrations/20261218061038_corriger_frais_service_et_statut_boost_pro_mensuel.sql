-- ROCYINTER : aucun frais de service acheteur et état du BOOST PRO mensuel.
DO $$
DECLARE
  d text;
  old_text text := E'    v_commission,p_prix-v_commission,';
  new_text text := E'    0,p_prix-v_commission,';
BEGIN
  SELECT pg_get_functiondef('public.rocy_publier_produit(text,bigint,text,text,text,text,text)'::regprocedure)
  INTO d;
  IF position(old_text IN d) = 0 THEN
    RAISE EXCEPTION 'Valeur frais_service attendue introuvable ; aucune modification appliquée.';
  END IF;
  EXECUTE replace(d, old_text, new_text);
END;
$$;

CREATE OR REPLACE FUNCTION public.rocy_mon_boost_pro_mensuel_statut()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_motif text;
  v_avantage record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Connexion obligatoire.';
  END IF;

  v_motif := 'BOOST PRO mensuel : ' || to_char(now(), 'YYYY-MM');

  SELECT id, produit_id, date_debut, date_fin, created_at
  INTO v_avantage
  FROM public.rocy_avantages_commerciaux
  WHERE vendeur_id = v_uid
    AND type_avantage = 'boost'
    AND origine = 'promotion'
    AND motif = v_motif
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'utilise', false, 'mois', to_char(now(), 'YYYY-MM'),
      'date_debut', NULL, 'date_fin', NULL, 'produit_id', NULL
    );
  END IF;

  RETURN jsonb_build_object(
    'utilise', true, 'mois', to_char(now(), 'YYYY-MM'),
    'date_debut', v_avantage.date_debut,
    'date_fin', v_avantage.date_fin,
    'produit_id', v_avantage.produit_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rocy_mon_boost_pro_mensuel_statut() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_mon_boost_pro_mensuel_statut() TO authenticated;
