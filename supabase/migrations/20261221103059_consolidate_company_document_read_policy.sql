DROP POLICY IF EXISTS rocy_documents_entreprise_lire_proprietaire_ou_admin ON public.rocy_documents_entreprise;
CREATE POLICY rocy_documents_entreprise_lire_proprietaire_ou_admin
ON public.rocy_documents_entreprise FOR SELECT TO authenticated
USING(user_id=(SELECT auth.uid()) OR public.rocy_a_permission('kyc.gerer'));

DROP POLICY IF EXISTS rocy_entreprise_upload_owner ON storage.objects;
CREATE POLICY rocy_entreprise_upload_owner ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='rocy-documents-entreprise'
 AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
 AND EXISTS(SELECT 1 FROM public.profils p WHERE p.id=(SELECT auth.uid()) AND p.role='vendeur' AND p.type_vendeur='entreprise'));

DROP POLICY IF EXISTS rocy_entreprise_read_owner_admin ON storage.objects;
CREATE POLICY rocy_entreprise_read_owner_admin ON storage.objects FOR SELECT TO authenticated
USING(bucket_id='rocy-documents-entreprise'
 AND ((storage.foldername(name))[1]=(SELECT auth.uid())::text OR public.rocy_a_permission('kyc.gerer')));
