CREATE INDEX IF NOT EXISTS rocy_dossiers_kyc_decide_par_idx ON public.rocy_dossiers_kyc(decide_par);
CREATE INDEX IF NOT EXISTS rocy_historique_kyc_acteur_id_idx ON public.rocy_historique_kyc(acteur_id);
CREATE INDEX IF NOT EXISTS rocy_historique_kyc_user_id_idx ON public.rocy_historique_kyc(user_id);
