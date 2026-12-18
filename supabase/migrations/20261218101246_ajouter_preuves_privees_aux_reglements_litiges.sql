
ALTER TABLE public.rocy_reglements_litiges
  ADD COLUMN IF NOT EXISTS preuve_remboursement_path text,
  ADD COLUMN IF NOT EXISTS retour_preuve_path text;

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES (
  'preuves_litiges','preuves_litiges',false,10485760,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public=false,
  file_size_limit=10485760,
  allowed_mime_types=EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS preuves_litiges_depot_autorise ON storage.objects;
CREATE POLICY preuves_litiges_depot_autorise
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='preuves_litiges'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND (storage.foldername(name))[2] IN ('remboursement','retour')
  AND (storage.foldername(name))[3]=(auth.uid())::text
  AND (
    (
      (storage.foldername(name))[2]='remboursement'
      AND public.rocy_a_permission('remboursements.traiter')
      AND EXISTS (
        SELECT 1 FROM public.rocy_reglements_litiges r
        WHERE r.litige_id=((storage.foldername(name))[1])::uuid
          AND r.remboursement_acheteur>0
          AND r.remboursement_statut='a_effectuer'
      )
    )
    OR
    (
      (storage.foldername(name))[2]='retour'
      AND public.rocy_a_permission('litiges.traiter')
      AND EXISTS (
        SELECT 1 FROM public.rocy_reglements_litiges r
        WHERE r.litige_id=((storage.foldername(name))[1])::uuid
          AND r.retour_marchandise=true
          AND r.retour_statut='a_retourner'
      )
    )
  )
);

DROP POLICY IF EXISTS preuves_litiges_lecture_autorisee ON storage.objects;
CREATE POLICY preuves_litiges_lecture_autorisee
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='preuves_litiges'
  AND (
    (
      (storage.foldername(name))[2]='remboursement'
      AND public.rocy_a_permission('remboursements.traiter')
    )
    OR
    (
      (storage.foldername(name))[2]='retour'
      AND (
        public.rocy_a_permission('litiges.lire')
        OR public.rocy_a_permission('litiges.instruire')
        OR public.rocy_a_permission('litiges.traiter')
      )
    )
  )
  AND EXISTS (
    SELECT 1 FROM public.rocy_reglements_litiges r
    WHERE r.litige_id=((storage.foldername(name))[1])::uuid
  )
);

DROP FUNCTION IF EXISTS public.rocy_enregistrer_remboursement_litige(uuid,text,text);
CREATE FUNCTION public.rocy_enregistrer_remboursement_litige(
  p_litige_id uuid,
  p_reference_remboursement text,
  p_preuve_remboursement text,
  p_preuve_path text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','storage','pg_temp'
AS $function$
DECLARE r public.rocy_reglements_litiges%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
 IF NOT public.rocy_a_permission('remboursements.traiter') THEN
  RAISE EXCEPTION 'Permission de traitement des remboursements refusée.';
 END IF;
 IF p_litige_id IS NULL THEN RAISE EXCEPTION 'Identifiant du litige obligatoire.'; END IF;
 IF p_reference_remboursement IS NULL OR length(trim(p_reference_remboursement))<3 OR length(trim(p_reference_remboursement))>200 THEN
  RAISE EXCEPTION 'Référence réelle du remboursement obligatoire (3 à 200 caractères).';
 END IF;
 IF p_preuve_remboursement IS NULL OR length(trim(p_preuve_remboursement))<10 OR length(trim(p_preuve_remboursement))>2000 THEN
  RAISE EXCEPTION 'Une description vérifiable du remboursement est obligatoire (10 à 2000 caractères).';
 END IF;
 IF p_preuve_path IS NULL OR length(p_preuve_path)>500
    OR p_preuve_path NOT LIKE p_litige_id::text||'/remboursement/'||auth.uid()::text||'/%' THEN
  RAISE EXCEPTION 'Chemin de preuve de remboursement invalide.';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='preuves_litiges' AND o.name=p_preuve_path) THEN
  RAISE EXCEPTION 'Le fichier de preuve du remboursement doit être téléversé avant la déclaration.';
 END IF;
 SELECT * INTO r FROM public.rocy_reglements_litiges WHERE litige_id=p_litige_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Règlement financier du litige introuvable.'; END IF;
 IF r.remboursement_acheteur<=0 OR r.remboursement_statut IS DISTINCT FROM 'a_effectuer' THEN
  RAISE EXCEPTION 'Aucun remboursement en attente pour ce règlement.';
 END IF;
 UPDATE public.rocy_reglements_litiges SET remboursement_statut='declare_execute',
  reference_remboursement=trim(p_reference_remboursement),preuve_remboursement=trim(p_preuve_remboursement),
  preuve_remboursement_path=p_preuve_path,
  remboursement_declare_par=auth.uid(),remboursement_declare_at=now(),updated_at=now() WHERE id=r.id;
 INSERT INTO public.rocy_journal_financier(acteur_id,commande_id,transaction_id,action,montant,resultat,details)
 VALUES(auth.uid(),r.commande_id,r.transaction_id,'remboursement_litige_execute_declare',r.remboursement_acheteur,
  'remboursement_manuelle_declare_avec_reference_et_preuve',
  jsonb_build_object('litige_id',p_litige_id,'reglement_id',r.id,'reference_remboursement',trim(p_reference_remboursement),
   'preuve_remboursement',trim(p_preuve_remboursement),'preuve_remboursement_path',p_preuve_path,
   'fonds_escrow_toujours_bloques',true,'verification_prestataire_automatique',false));
 INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
 VALUES(auth.uid(),'remboursement_litige_declare_execute','reference_et_fichier_preuve_enregistres_verification_manuelle',
  jsonb_build_object('litige_id',p_litige_id,'reglement_id',r.id,'preuve_remboursement_path',p_preuve_path),'rpc');
 RETURN jsonb_build_object('success',true,'remboursement_statut','declare_execute',
  'montant',r.remboursement_acheteur,'verification_prestataire_automatique',false);
END;
$function$;

DROP FUNCTION IF EXISTS public.rocy_enregistrer_retour_marchandise_litige(uuid,text,text);
CREATE FUNCTION public.rocy_enregistrer_retour_marchandise_litige(
  p_litige_id uuid,
  p_reference_retour text,
  p_preuve_retour text,
  p_preuve_path text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','storage','pg_temp'
AS $function$
DECLARE r public.rocy_reglements_litiges%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
 IF NOT public.rocy_a_permission('litiges.traiter') THEN
  RAISE EXCEPTION 'Permission de traitement des litiges refusée.';
 END IF;
 IF p_litige_id IS NULL THEN RAISE EXCEPTION 'Identifiant du litige obligatoire.'; END IF;
 IF p_reference_retour IS NULL OR length(trim(p_reference_retour))<3 OR length(trim(p_reference_retour))>200 THEN
  RAISE EXCEPTION 'Référence de retour obligatoire (3 à 200 caractères).';
 END IF;
 IF p_preuve_retour IS NULL OR length(trim(p_preuve_retour))<10 OR length(trim(p_preuve_retour))>2000 THEN
  RAISE EXCEPTION 'Description de preuve de réception obligatoire (10 à 2000 caractères).';
 END IF;
 IF p_preuve_path IS NULL OR length(p_preuve_path)>500
    OR p_preuve_path NOT LIKE p_litige_id::text||'/retour/'||auth.uid()::text||'/%' THEN
  RAISE EXCEPTION 'Chemin de preuve de retour invalide.';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='preuves_litiges' AND o.name=p_preuve_path) THEN
  RAISE EXCEPTION 'Le fichier de preuve du retour doit être téléversé avant la confirmation.';
 END IF;
 SELECT * INTO r FROM public.rocy_reglements_litiges WHERE litige_id=p_litige_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Règlement financier du litige introuvable.'; END IF;
 IF NOT r.retour_marchandise OR r.retour_statut IS DISTINCT FROM 'a_retourner' THEN
  RAISE EXCEPTION 'Aucun retour de marchandise en attente de confirmation.';
 END IF;
 UPDATE public.rocy_reglements_litiges SET retour_statut='retour_recu',
  retour_reference=trim(p_reference_retour),retour_preuve=trim(p_preuve_retour),
  retour_preuve_path=p_preuve_path,
  retour_confirme_par=auth.uid(),retour_confirme_at=now(),updated_at=now()
 WHERE id=r.id;
 INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
 VALUES(auth.uid(),'retour_marchandise_litige_confirme','reception_retour_declaree_avec_fichier_preuve',
  jsonb_build_object('litige_id',p_litige_id,'reglement_id',r.id,
   'reference_retour',trim(p_reference_retour),'retour_preuve_path',p_preuve_path),'rpc');
 RETURN jsonb_build_object('success',true,'retour_statut','retour_recu',
  'verification_transporteur_automatique',false);
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_enregistrer_remboursement_litige(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_enregistrer_remboursement_litige(uuid,text,text,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.rocy_enregistrer_retour_marchandise_litige(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_enregistrer_retour_marchandise_litige(uuid,text,text,text) TO authenticated,service_role;
