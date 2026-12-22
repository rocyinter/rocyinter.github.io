CREATE INDEX IF NOT EXISTS idx_rocy_documents_entreprise_decide_par
  ON public.rocy_documents_entreprise (decide_par);

CREATE INDEX IF NOT EXISTS idx_rocy_kyc_document_acces_audit_acteur_id
  ON public.rocy_kyc_document_acces_audit (acteur_id);
