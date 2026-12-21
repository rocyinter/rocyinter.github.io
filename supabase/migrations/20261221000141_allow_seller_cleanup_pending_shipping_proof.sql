-- Le vendeur peut supprimer uniquement sa preuve tant que l'expédition n'est pas déclarée.
DROP POLICY IF EXISTS vendeur_supprime_preuve_expedition_non_validee ON storage.objects;
CREATE POLICY vendeur_supprime_preuve_expedition_non_validee
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='preuves_expedition'
  AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
  AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  AND EXISTS(SELECT 1 FROM public.commandes c
    WHERE c.id=((storage.foldername(name))[2])::uuid
      AND c.vendeur_id=(SELECT auth.uid()) AND c.statut='paiement_confirme')
);
