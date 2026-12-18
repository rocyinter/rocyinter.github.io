-- Synchronisation contrôlée de l'adresse Auth vers le profil
REVOKE UPDATE (email) ON TABLE public.profils FROM authenticated;
REVOKE UPDATE (piece_identite_url, kyc_statut, kyc_date, kyc_verifie, kyc_type, kyc_numero)
  ON TABLE public.profils FROM authenticated;

CREATE OR REPLACE FUNCTION public.rocy_synchroniser_email_profil()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise.';
  END IF;
  SELECT u.email, u.email_confirmed_at INTO v_email, v_confirmed_at
  FROM auth.users u WHERE u.id = v_uid;
  IF v_email IS NULL OR v_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Adresse email non confirmée.';
  END IF;
  UPDATE public.profils SET email = v_email, email_verifie = true WHERE id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profil introuvable.'; END IF;
  RETURN jsonb_build_object('email', v_email, 'email_verifie', true);
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_synchroniser_email_profil() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_synchroniser_email_profil() TO authenticated;

CREATE TABLE IF NOT EXISTS public.rocy_dossiers_kyc (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('cni','passeport','permis')),
  document_path text NOT NULL UNIQUE,
  document_mime text NOT NULL CHECK (document_mime IN ('image/jpeg','image/png','image/webp','application/pdf')),
  document_size bigint NOT NULL CHECK (document_size BETWEEN 1 AND 10485760),
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','verifie','refuse')),
  date_soumission timestamptz NOT NULL DEFAULT now(),
  date_decision timestamptz,
  decide_par uuid REFERENCES auth.users(id),
  motif_decision text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS rocy_dossiers_kyc_user_id_uidx ON public.rocy_dossiers_kyc(user_id);
CREATE INDEX IF NOT EXISTS rocy_dossiers_kyc_statut_date_idx ON public.rocy_dossiers_kyc(statut, date_soumission DESC);
ALTER TABLE public.rocy_dossiers_kyc ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rocy_dossiers_kyc FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.rocy_dossiers_kyc FROM authenticated;
GRANT SELECT ON TABLE public.rocy_dossiers_kyc TO authenticated;
DROP POLICY IF EXISTS "Lire son dossier KYC" ON public.rocy_dossiers_kyc;
CREATE POLICY "Lire son dossier KYC" ON public.rocy_dossiers_kyc
FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

CREATE TABLE IF NOT EXISTS public.rocy_historique_kyc (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id uuid NOT NULL REFERENCES public.rocy_dossiers_kyc(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  acteur_id uuid REFERENCES auth.users(id),
  action text NOT NULL CHECK (action IN ('soumis','resoumis','verifie','refuse')),
  statut_avant text,
  statut_apres text NOT NULL CHECK (statut_apres IN ('en_attente','verifie','refuse')),
  motif text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rocy_historique_kyc_dossier_date_idx ON public.rocy_historique_kyc(dossier_id, created_at DESC);
ALTER TABLE public.rocy_historique_kyc ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rocy_historique_kyc FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.rocy_historique_kyc TO service_role;

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('rocy-kyc-documents','rocy-kyc-documents',false,10485760,ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=10485760,allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp','application/pdf'];

DROP POLICY IF EXISTS "KYC deposer son document" ON storage.objects;
CREATE POLICY "KYC deposer son document" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='rocy-kyc-documents' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
DROP POLICY IF EXISTS "KYC lire son document" ON storage.objects;
CREATE POLICY "KYC lire son document" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='rocy-kyc-documents' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);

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
 IF p_user_id IS NULL OR p_document_type NOT IN ('cni','passeport','permis')
 OR p_document_mime NOT IN ('image/jpeg','image/png','image/webp','application/pdf')
 OR p_document_size NOT BETWEEN 1 AND 10485760
 OR split_part(COALESCE(p_document_path,''),'/',1)<>p_user_id::text
 OR array_length(string_to_array(COALESCE(p_document_path,''),'/'),1)<>3 THEN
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

CREATE OR REPLACE FUNCTION public.rocy_kyc_enregistrer_decision(
 p_dossier_id uuid,p_acteur_id uuid,p_decision text,p_motif text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp
AS $$
DECLARE
 v_dossier public.rocy_dossiers_kyc%ROWTYPE;
 v_motif text:=NULLIF(btrim(p_motif),'');
BEGIN
 IF p_dossier_id IS NULL OR p_acteur_id IS NULL OR p_decision NOT IN ('verifie','refuse')
 OR (p_decision='refuse' AND (v_motif IS NULL OR length(v_motif)<5 OR length(v_motif)>1000))
 OR (p_decision='verifie' AND v_motif IS NOT NULL AND length(v_motif)>1000) THEN
  RAISE EXCEPTION 'Décision KYC invalide.';
 END IF;
 SELECT * INTO v_dossier FROM public.rocy_dossiers_kyc WHERE id=p_dossier_id FOR UPDATE;
 IF NOT FOUND OR v_dossier.statut<>'en_attente' THEN RAISE EXCEPTION 'Dossier absent ou déjà traité.'; END IF;
 UPDATE public.rocy_dossiers_kyc SET statut=p_decision,date_decision=now(),decide_par=p_acteur_id,motif_decision=v_motif,updated_at=now() WHERE id=p_dossier_id;
 UPDATE public.profils SET kyc_statut=p_decision,kyc_verifie=(p_decision='verifie'),kyc_date=now() WHERE id=v_dossier.user_id;
 INSERT INTO public.rocy_historique_kyc(dossier_id,user_id,acteur_id,action,statut_avant,statut_apres,motif)
 VALUES(v_dossier.id,v_dossier.user_id,p_acteur_id,p_decision,v_dossier.statut,p_decision,v_motif);
 RETURN jsonb_build_object('dossier_id',v_dossier.id,'statut',p_decision);
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_kyc_enregistrer_decision(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_kyc_enregistrer_decision(uuid,uuid,text,text) TO service_role;
