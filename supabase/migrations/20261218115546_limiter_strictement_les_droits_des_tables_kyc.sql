REVOKE ALL ON TABLE public.rocy_dossiers_kyc FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.rocy_dossiers_kyc TO authenticated;
GRANT ALL ON TABLE public.rocy_dossiers_kyc TO service_role;

REVOKE ALL ON TABLE public.rocy_historique_kyc FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.rocy_historique_kyc TO service_role;
