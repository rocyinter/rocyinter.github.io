DROP POLICY IF EXISTS rocy_entreprise_delete_orphan_owner ON storage.objects;
CREATE POLICY rocy_entreprise_delete_orphan_owner ON storage.objects FOR DELETE TO authenticated
USING(bucket_id='rocy-documents-entreprise'
 AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
 AND EXISTS(SELECT 1 FROM public.profils p WHERE p.id=(SELECT auth.uid()) AND p.role='vendeur' AND p.type_vendeur='entreprise')
 AND NOT EXISTS(SELECT 1 FROM public.rocy_documents_entreprise d WHERE d.user_id=(SELECT auth.uid()) AND d.object_path=objects.name));
