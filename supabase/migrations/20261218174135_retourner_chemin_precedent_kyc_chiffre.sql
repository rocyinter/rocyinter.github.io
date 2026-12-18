CREATE OR REPLACE FUNCTION public.rocy_kyc_enregistrer_soumission_chiffree(
 p_user_id uuid,p_document_type text,p_document_path text,p_document_mime text,p_document_size bigint,
 p_ciphertext text,p_iv text,p_key_version text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
DECLARE v_result jsonb; v_dossier uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Accès service interne uniquement.';
 END IF;
 IF p_ciphertext IS NULL OR length(p_ciphertext)>12000
    OR p_iv IS NULL OR length(p_iv)>128
    OR p_key_version IS DISTINCT FROM 'v1' THEN
  RAISE EXCEPTION 'Données chiffrées KYC invalides.';
 END IF;
 v_result:=public.rocy_kyc_enregistrer_soumission(
  p_user_id,p_document_type,p_document_path,p_document_mime,p_document_size
 );
 SELECT id INTO v_dossier
 FROM public.rocy_dossiers_kyc
 WHERE user_id=p_user_id
 FOR UPDATE;
 IF v_dossier IS NULL THEN
  RAISE EXCEPTION 'Dossier KYC non créé.';
 END IF;
 UPDATE public.rocy_dossiers_kyc
 SET document_number_ciphertext=p_ciphertext,
     document_number_iv=p_iv,
     document_number_key_version=p_key_version,
     updated_at=now()
 WHERE id=v_dossier;
 RETURN COALESCE(v_result,'{}'::jsonb)
   || jsonb_build_object('dossier_id',v_dossier,'statut','en_attente');
END;
$$;