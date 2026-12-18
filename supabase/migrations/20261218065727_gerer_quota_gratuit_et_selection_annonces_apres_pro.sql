-- ROCYINTER: déclassement PRO, quota gratuit et sélection des annonces conservées.
-- Les annonces restent en base; seules celles hors quota sont rendues non publiques.

CREATE OR REPLACE FUNCTION public.rocy_synchroniser_statut_pro_vendeur(p_vendeur_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_actif boolean;
  v_fin timestamptz;
  v_n integer := 0;
  v_en_ligne integer := 0;
BEGIN
  IF p_vendeur_id IS NULL THEN
    RAISE EXCEPTION 'Vendeur requis.';
  END IF;

  v_actif := public.rocy_pro_est_actif(p_vendeur_id);

  SELECT GREATEST(
    COALESCE(p.fin_pro, '-infinity'::timestamptz),
    COALESCE(p.pro_fin, '-infinity'::timestamptz),
    COALESCE(p.date_fin_pro, '-infinity'::timestamptz),
    COALESCE((
      SELECT max(a.date_fin)
      FROM public.rocy_avantages_commerciaux a
      WHERE a.vendeur_id = p_vendeur_id
        AND a.type_avantage = 'pro'
        AND a.statut = 'actif'
        AND a.date_debut <= now()
        AND a.date_fin > now()
    ), '-infinity'::timestamptz)
  )
  INTO v_fin
  FROM public.profils p
  WHERE p.id = p_vendeur_id;

  UPDATE public.produits
  SET statut_vendeur = CASE WHEN v_actif THEN 'pro' ELSE 'gratuit' END,
      abonnement = CASE WHEN v_actif THEN 'pro' ELSE 'gratuit' END,
      type_compte = CASE WHEN v_actif THEN 'pro' ELSE 'gratuit' END,
      fin_pro_vendeur = CASE WHEN v_actif THEN NULLIF(v_fin,'-infinity'::timestamptz) ELSE NULL END
  WHERE vendeur_id = p_vendeur_id OR user_id = p_vendeur_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  IF v_actif THEN
    UPDATE public.produits
    SET statut = 'en_ligne'
    WHERE (vendeur_id = p_vendeur_id OR user_id = p_vendeur_id)
      AND statut = 'en_pause_quota';
  ELSE
    SELECT count(*)::integer INTO v_en_ligne
    FROM public.produits
    WHERE (vendeur_id = p_vendeur_id OR user_id = p_vendeur_id)
      AND statut = 'en_ligne';

    IF v_en_ligne > 5 THEN
      UPDATE public.produits
      SET statut = 'en_pause_quota'
      WHERE (vendeur_id = p_vendeur_id OR user_id = p_vendeur_id)
        AND statut = 'en_ligne';
    END IF;
  END IF;

  RETURN v_n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_sync_profil_pro_vers_produits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF NEW.statut_pro IS DISTINCT FROM OLD.statut_pro
     OR NEW.abonnement IS DISTINCT FROM OLD.abonnement
     OR NEW.is_pro IS DISTINCT FROM OLD.is_pro
     OR NEW.fin_pro IS DISTINCT FROM OLD.fin_pro
     OR NEW.pro_fin IS DISTINCT FROM OLD.pro_fin
     OR NEW.date_fin_pro IS DISTINCT FROM OLD.date_fin_pro
     OR NEW.statut IS DISTINCT FROM OLD.statut
     OR NEW.type_compte IS DISTINCT FROM OLD.type_compte
     OR NEW.statut_vendeur IS DISTINCT FROM OLD.statut_vendeur THEN
    PERFORM public.rocy_synchroniser_statut_pro_vendeur(NEW.id);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_vendeur_choisir_produits_gratuits(p_produit_ids bigint[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_ids bigint[] := COALESCE(p_produit_ids, ARRAY[]::bigint[]);
  v_valides integer := 0;
  v_en_ligne integer := 0;
  v_en_pause integer := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  IF public.rocy_compte_est_bloque() THEN
    RAISE EXCEPTION 'Votre compte est bloqué. Modification impossible.';
  END IF;

  SELECT role INTO v_role FROM public.profils WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_role <> 'vendeur' THEN
    RAISE EXCEPTION 'Accès réservé au vendeur propriétaire.';
  END IF;
  IF public.rocy_pro_est_actif(v_uid) THEN
    RAISE EXCEPTION 'La sélection du quota gratuit ne concerne que les vendeurs sans PRO actif.';
  END IF;

  IF cardinality(v_ids) > 5 THEN RAISE EXCEPTION 'Le quota gratuit est limité à 5 produits.'; END IF;
  IF array_position(v_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'La sélection contient un identifiant invalide.';
  END IF;
  IF cardinality(v_ids) <> (
    SELECT count(DISTINCT x.id)::integer FROM unnest(v_ids) AS x(id)
  ) THEN RAISE EXCEPTION 'La sélection contient des doublons.'; END IF;

  SELECT count(DISTINCT p.id)::integer INTO v_valides
  FROM public.produits p
  WHERE (p.vendeur_id = v_uid OR p.user_id = v_uid)
    AND p.statut IN ('en_ligne', 'en_pause_quota')
    AND p.id = ANY(v_ids);

  IF v_valides <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Un ou plusieurs produits ne vous appartiennent pas ou ne sont pas sélectionnables.';
  END IF;

  UPDATE public.produits p
  SET statut = CASE WHEN p.id = ANY(v_ids) THEN 'en_ligne' ELSE 'en_pause_quota' END
  WHERE (p.vendeur_id = v_uid OR p.user_id = v_uid)
    AND p.statut IN ('en_ligne', 'en_pause_quota');

  SELECT count(*) FILTER (WHERE p.statut = 'en_ligne')::integer,
         count(*) FILTER (WHERE p.statut = 'en_pause_quota')::integer
  INTO v_en_ligne, v_en_pause
  FROM public.produits p
  WHERE p.vendeur_id = v_uid OR p.user_id = v_uid;

  RETURN jsonb_build_object('en_ligne',COALESCE(v_en_ligne,0),
                            'en_pause_quota',COALESCE(v_en_pause,0),'limite',5);
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_vendeur_choisir_produits_gratuits(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_choisir_produits_gratuits(bigint[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_utiliser_boost_pro_mensuel(p_produit_id bigint)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_fin_pro timestamptz;
    v_boost_fin_ancien timestamptz;
    v_date_debut timestamptz;
    v_date_fin timestamptz;
    v_attribution_id uuid;
    v_statut text;
    v_motif text;
    v_statut_produit text;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
    IF public.rocy_compte_est_bloque() THEN
        RAISE EXCEPTION 'Votre compte est bloqué. Utilisation du BOOST impossible.';
    END IF;

    SELECT GREATEST(COALESCE(fin_pro,'-infinity'::timestamptz),
                    COALESCE(pro_fin,'-infinity'::timestamptz),
                    COALESCE(date_fin_pro,'-infinity'::timestamptz))
    INTO v_fin_pro
    FROM public.profils
    WHERE id = v_uid AND (statut_pro='pro' OR abonnement='pro' OR is_pro=true)
    FOR UPDATE;

    IF NOT FOUND OR v_fin_pro <= now() THEN
        RAISE EXCEPTION 'Abonnement PRO actif requis.';
    END IF;

    v_motif := 'BOOST PRO mensuel : ' || to_char(now(), 'YYYY-MM');
    IF EXISTS (
        SELECT 1 FROM public.rocy_avantages_commerciaux
        WHERE vendeur_id=v_uid AND type_avantage='boost'
          AND origine='promotion' AND motif=v_motif
    ) THEN RAISE EXCEPTION 'Le BOOST gratuit de ce mois a déjà été utilisé.'; END IF;

    SELECT boost_fin, statut INTO v_boost_fin_ancien, v_statut_produit
    FROM public.produits
    WHERE id=p_produit_id AND (vendeur_id=v_uid OR user_id=v_uid)
    FOR UPDATE;

    IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable ou non détenu par ce vendeur.'; END IF;
    IF v_statut_produit <> 'en_ligne' THEN
        RAISE EXCEPTION 'Le BOOST PRO est réservé aux produits actuellement en ligne.';
    END IF;

    SELECT GREATEST(now(),COALESCE(MAX(date_fin),now()),
      COALESCE(CASE WHEN v_boost_fin_ancien>now() THEN v_boost_fin_ancien ELSE now() END,now()))
    INTO v_date_debut
    FROM public.boosts
    WHERE produit_id=p_produit_id AND statut IN ('actif','programme') AND date_fin>now();

    v_date_fin := v_date_debut + interval '7 days';
    v_statut := CASE WHEN v_date_debut<=now() THEN 'actif' ELSE 'programme' END;

    INSERT INTO public.rocy_avantages_commerciaux (
      vendeur_id,type_avantage,produit_id,quantite,duree_jours,montant_attribue,
      origine,motif,statut,date_debut,date_fin,attribue_par
    ) VALUES (
      v_uid,'boost',p_produit_id,1,7,0,'promotion',v_motif,'actif',
      v_date_debut,v_date_fin,v_uid
    ) RETURNING id INTO v_attribution_id;

    INSERT INTO public.boosts (
      annonce_id,produit_id,vendeur_id,attribution_id,type_boost,montant_boost,
      date_debut,date_fin,statut
    ) VALUES (
      NULL,p_produit_id,v_uid,v_attribution_id,'pro_mensuel',0,
      v_date_debut,v_date_fin,v_statut
    );

    IF v_statut='actif' THEN
      UPDATE public.produits SET boost=true,boost_debut=v_date_debut,
        boost_fin=v_date_fin,is_boosted=true,boost_actif=true
      WHERE id=p_produit_id;
    END IF;
    RETURN v_attribution_id;
END;
$function$;
