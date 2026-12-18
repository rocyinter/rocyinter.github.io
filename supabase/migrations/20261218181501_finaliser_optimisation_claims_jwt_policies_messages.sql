-- ROCYINTER : normaliser l'initialisation des claims JWT dans les politiques messages.
ALTER POLICY messages_envoi_participants ON public.messages
WITH CHECK (
  auteur_id = (SELECT auth.uid())
  AND lower(auteur_email) = lower(((SELECT auth.jwt()) ->> 'email'))
  AND produit_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.produits p
    WHERE p.id = messages.produit_id
      AND p.vendeur_id::text = messages.vendeur_id
      AND (
        (
          (SELECT auth.uid())::text <> p.vendeur_id::text
          AND messages.destinataire_id = p.vendeur_id::text
        )
        OR
        (
          (SELECT auth.uid())::text = p.vendeur_id::text
          AND messages.destinataire_id <> (SELECT auth.uid())::text
          AND (SELECT rocy_private.message_profil_existe(messages.destinataire_id))
        )
      )
  )
  AND NOT (SELECT public.rocy_compte_est_bloque())
);

ALTER POLICY messages_lecture_participants ON public.messages
USING (
  auteur_email = ((SELECT auth.jwt()) ->> 'email')
  OR destinataire_id = (SELECT auth.uid())::text
  OR vendeur_id = (SELECT auth.uid())::text
);
