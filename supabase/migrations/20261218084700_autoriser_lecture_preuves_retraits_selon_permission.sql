-- Les preuves de retrait sont visibles uniquement avec la permission dédiée.
-- Le vendeur conserve l'accès à ses propres preuves.
DROP POLICY IF EXISTS preuves_retraits_lecture_autorisee ON storage.objects;

CREATE POLICY preuves_retraits_lecture_autorisee
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'preuves_retraits'
  AND (
    (
      split_part(name, '/', 1) = (auth.uid())::text
      AND EXISTS (
        SELECT 1
        FROM public.retraits r
        WHERE r.id::text = split_part(objects.name, '/', 2)
          AND COALESCE(r.vendeur_id, r.user_id) = auth.uid()
      )
    )
    OR public.rocy_a_permission('retraits.preuves.lire')
  )
);
