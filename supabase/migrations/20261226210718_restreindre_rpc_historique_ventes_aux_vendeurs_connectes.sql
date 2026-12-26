REVOKE ALL ON FUNCTION public.rocy_vendeur_historique_ventes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_historique_ventes() TO authenticated;
