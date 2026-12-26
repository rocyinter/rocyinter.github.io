CREATE OR REPLACE FUNCTION public.rocy_publier_produit_multidevise(
 p_nom text,p_prix numeric,p_devise text,p_categorie text,p_ville text,
 p_livraison text,p_description text,p_photo text,p_photos text[]
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp' AS $$
DECLARE v_id bigint; v_devise text := upper(COALESCE(p_devise,'XOF'));
BEGIN
 IF p_prix IS NULL OR p_prix <= 0 OR p_prix > 9999999999999999.99
    OR p_prix <> round(p_prix,2)
    OR (v_devise='XOF' AND p_prix <> trunc(p_prix))
    OR v_devise NOT IN ('XOF','EUR','USD','GBP','NGN','GHS') THEN
   RAISE EXCEPTION 'Prix ou devise invalide.';
 END IF;
 v_id := public.rocy_publier_produit_avec_photos(
   p_nom,round(p_prix)::bigint,p_categorie,p_ville,p_livraison,p_description,p_photo,p_photos
 );
 UPDATE public.produits SET prix_montant=p_prix,devise_prix=v_devise WHERE id=v_id;
 RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.rocy_modifier_produit_multidevise(
 p_id bigint,p_nom text,p_prix numeric,p_devise text,p_categorie text,p_ville text,
 p_livraison text,p_description text,p_photo text,p_photos text[]
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp' AS $$
DECLARE v_id bigint; v_devise text := upper(COALESCE(p_devise,'XOF'));
BEGIN
 IF p_prix IS NULL OR p_prix <= 0 OR p_prix > 9999999999999999.99
    OR p_prix <> round(p_prix,2)
    OR (v_devise='XOF' AND p_prix <> trunc(p_prix))
    OR v_devise NOT IN ('XOF','EUR','USD','GBP','NGN','GHS') THEN
   RAISE EXCEPTION 'Prix ou devise invalide.';
 END IF;
 v_id := public.rocy_modifier_produit_avec_photos(
   p_id,p_nom,round(p_prix)::bigint,p_categorie,p_ville,p_livraison,p_description,p_photo,p_photos
 );
 UPDATE public.produits SET prix_montant=p_prix,devise_prix=v_devise WHERE id=v_id;
 RETURN v_id;
END; $$;
