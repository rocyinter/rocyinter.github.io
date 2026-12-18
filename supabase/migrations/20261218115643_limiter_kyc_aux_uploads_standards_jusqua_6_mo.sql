ALTER TABLE public.rocy_dossiers_kyc
  DROP CONSTRAINT IF EXISTS rocy_dossiers_kyc_document_size_check;
ALTER TABLE public.rocy_dossiers_kyc
  ADD CONSTRAINT rocy_dossiers_kyc_document_size_check
  CHECK (document_size BETWEEN 1 AND 6291456);

UPDATE storage.buckets
SET file_size_limit = 6291456
WHERE id = 'rocy-kyc-documents';

CREATE OR REPLACE FUNCTION public.rocy_kyc_enregistrer_soumission(
 p_user_id uuid,p_document_type text,p_document_path text,p_document_mime text,p_document_size bigint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp
AS $$
DECLARE
 v_existing public.rocy_dossiers_kyc%ROWTYPE;
 v_profile_status text;
 v_profile_verified boolean;
 v_previous_path text;
 v_action text;
BEGIN
 IF p_user_id IS NULL OR p_document_type IS NULL OR p_document_type NOT IN ('cni','passeport','permis')
 OR p_document_path IS NULL
 OR p_document_path !~ ('^'||p_user_id::text||'/[0-9a-fA-F-]{36}/piece\.(jpg|png|webp|pdf)$')
 OR p_document_mime IS NULL OR p_document_mime NOT IN ('image/jpeg','image/png','image/webp','application/pdf')
 OR p_document_size IS NULL OR p_document_size NOT BETWEEN 1 AND 6291456
 OR split_part(p_document_path,'/',1)<>p_user_id::text
 OR array_length(string_to_array(p_document_path,'/'),1)<>3 THEN
  RAISE EXCEPTION 'Données KYC invalides.';
 END IF;
 SELECT p.kyc_statut,COALESCE(p.kyc_verifie,false) INTO v_profile_status,v_profile_verified
 FROM public.profils p WHERE p.id=p_user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Profil introuvable.'; END IF;
 IF COALESCE(v_profile_verified,false) OR v_profile_status='verifie' THEN RAISE EXCEPTION 'Identité déjà vérifiée.'; END IF;
 SELECT * INTO v_existing FROM public.rocy_dossiers_kyc WHERE user_id=p_user_id FOR UPDATE;
 IF FOUND THEN
  IF v_existing.statut='en_attente' OR v_existing.statut='verifie' THEN RAISE EXCEPTION 'Une demande KYC est déjà en cours ou validée.'; END IF;
  v_previous_path:=v_existing.document_path; v_action:='resoumis';
  UPDATE public.rocy_dossiers_kyc SET document_type=p_document_type,document_path=p_document_path,document_mime=p_document_mime,
   document_size=p_document_size,statut='en_attente',date_soumission=now(),date_decision=NULL,decide_par=NULL,motif_decision=NULL,updated_at=now()
  WHERE id=v_existing.id;
 ELSE
  v_action:='soumis';
  INSERT INTO public.rocy_dossiers_kyc(user_id,document_type,document_path,document_mime,document_size,statut)
  VALUES(p_user_id,p_document_type,p_document_path,p_document_mime,p_document_size,'en_attente')
  RETURNING id INTO v_existing.id;
 END IF;
 UPDATE public.profils SET piece_identite_url=p_document_path,kyc_type=p_document_type,kyc_numero=NULL,
  kyc_statut='en_attente',kyc_verifie=false,kyc_date=now() WHERE id=p_user_id;
 INSERT INTO public.rocy_historique_kyc(dossier_id,user_id,acteur_id,action,statut_avant,statut_apres)
 VALUES(v_existing.id,p_user_id,p_user_id,v_action,CASE WHEN v_action='resoumis' THEN 'refuse' ELSE NULL END,'en_attente');
 RETURN jsonb_build_object('dossier_id',v_existing.id,'statut','en_attente','previous_path',v_previous_path);
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_kyc_enregistrer_soumission(uuid,text,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_kyc_enregistrer_soumission(uuid,text,text,text,bigint) TO service_role;
