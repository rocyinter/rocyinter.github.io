-- ROCYINTER — consultation de l'historique complet des décisions de modération
CREATE OR REPLACE FUNCTION public.rocy_admin_lister_historique_moderation()
RETURNS SETOF jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT public.rocy_admin_verifier_permission_annonces('produits.lire') THEN
    RAISE EXCEPTION 'Permission insuffisante pour consulter l’historique des annonces.';
  END IF;
  RETURN QUERY
  SELECT jsonb_build_object(
    'id',h.id,'produit_id',h.produit_id,'acteur_id',h.acteur_id,
    'acteur',COALESCE(NULLIF(pr.nom_complet,''),NULLIF(pr.nom,''),'Équipe ROCYINTER'),
    'action',h.action,'ancien_statut',h.ancien_statut,
    'nouveau_statut',h.nouveau_statut,'motif',h.motif,
    'details',h.details,'created_at',h.created_at
  )
  FROM public.rocy_historique_moderation_annonces h
  LEFT JOIN public.profils pr ON pr.id=h.acteur_id
  ORDER BY h.created_at DESC
  LIMIT 1000;
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_admin_lister_historique_moderation() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_historique_moderation() TO authenticated;
NOTIFY pgrst, 'reload schema';
