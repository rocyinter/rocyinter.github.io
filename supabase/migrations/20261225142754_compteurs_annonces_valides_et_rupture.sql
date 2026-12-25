-- ROCYINTER — compteurs cohérents avec les annonces validées en pause quota
CREATE OR REPLACE FUNCTION public.rocy_admin_compteurs_annonces()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT public.rocy_admin_verifier_permission_annonces('produits.lire') THEN
    RAISE EXCEPTION 'Permission insuffisante pour consulter les compteurs.';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'en_attente',count(*) FILTER (WHERE statut='en_attente_validation'),
      'en_ligne',count(*) FILTER (WHERE statut IN ('en_ligne','en_pause_quota')),
      'suspendues',count(*) FILTER (WHERE statut='suspendue'),
      'refusees',count(*) FILTER (WHERE statut='refusee'),
      'rupture_stock',count(*) FILTER (WHERE statut IN ('en_ligne','en_pause_quota') AND quantite_stock=0),
      'modifications_en_attente',count(*) FILTER (WHERE revision_en_attente=true)
    )
    FROM public.produits
  );
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_admin_compteurs_annonces() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_compteurs_annonces() TO authenticated;
