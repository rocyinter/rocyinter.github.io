-- ROCYINTER : optimiser les politiques RLS, indexer les clés étrangères publiques
-- et réserver les fonctions de déclenchement téléphonique à leurs triggers.

CREATE INDEX IF NOT EXISTS boosts_annonce_id_fk_idx ON public.boosts (annonce_id);
CREATE INDEX IF NOT EXISTS boosts_attribution_id_fk_idx ON public.boosts (attribution_id);
CREATE INDEX IF NOT EXISTS boosts_produit_id_fk_idx ON public.boosts (produit_id);
CREATE INDEX IF NOT EXISTS messages_logistique_annonce_id_fk_idx ON public.messages_logistique (annonce_id);
CREATE INDEX IF NOT EXISTS rocy_avantages_attribue_par_fk_idx ON public.rocy_avantages_commerciaux (attribue_par);
CREATE INDEX IF NOT EXISTS rocy_avantages_paiement_id_fk_idx ON public.rocy_avantages_commerciaux (paiement_id);
CREATE INDEX IF NOT EXISTS rocy_avantages_produit_id_fk_idx ON public.rocy_avantages_commerciaux (produit_id);
CREATE INDEX IF NOT EXISTS rocy_avantages_vendeur_id_fk_idx ON public.rocy_avantages_commerciaux (vendeur_id);
CREATE INDEX IF NOT EXISTS rocy_collaborateurs_created_by_fk_idx ON public.rocy_collaborateurs (created_by);
CREATE INDEX IF NOT EXISTS rocy_journal_transaction_id_fk_idx ON public.rocy_journal_financier (transaction_id);
CREATE INDEX IF NOT EXISTS rocy_journal_vendeur_id_fk_idx ON public.rocy_journal_financier (vendeur_id);
CREATE INDEX IF NOT EXISTS rocy_kyc_audit_acteur_id_fk_idx ON public.rocy_kyc_acces_identite_audit (acteur_id);
CREATE INDEX IF NOT EXISTS rocy_litiges_transaction_id_fk_idx ON public.rocy_litiges (transaction_id);
CREATE INDEX IF NOT EXISTS rocy_litiges_instructions_litige_id_fk_idx ON public.rocy_litiges_instructions (litige_id);
CREATE INDEX IF NOT EXISTS rocy_mouvements_commande_id_fk_idx ON public.rocy_mouvements_vendeurs (commande_id);
CREATE INDEX IF NOT EXISTS rocy_reglements_transaction_id_fk_idx ON public.rocy_reglements_litiges (transaction_id);
CREATE INDEX IF NOT EXISTS rocy_verifications_tel_traite_par_fk_idx ON public.rocy_verifications_telephone (traite_par);
CREATE INDEX IF NOT EXISTS transactions_annonce_id_fk_idx ON public.transactions (annonce_id);

ALTER POLICY commandes_lecture_acheteur ON public.commandes
USING (acheteur_id = (SELECT auth.uid()));
ALTER POLICY commandes_lecture_vendeur ON public.commandes
USING (vendeur_id = (SELECT auth.uid()));

ALTER POLICY messages_envoi_participants ON public.messages
WITH CHECK (
  auteur_id = (SELECT auth.uid())
  AND lower(auteur_email) = lower((SELECT auth.jwt() ->> 'email'))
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
  auteur_email = (SELECT auth.jwt() ->> 'email')
  OR destinataire_id = (SELECT auth.uid())::text
  OR vendeur_id = (SELECT auth.uid())::text
);

ALTER POLICY notifications_lecture_personnelle ON public.notifications_utilisateurs
USING (destinataire_id = (SELECT auth.uid()));

ALTER POLICY paiements_lecture_vendeur ON public.paiements
USING (vendeur_id = (SELECT auth.uid())::text);

ALTER POLICY produits_lecture_authentifiee ON public.produits
USING (
  statut = 'en_ligne'
  OR vendeur_id = (SELECT auth.uid())
  OR user_id = (SELECT auth.uid())
  OR (SELECT public.rocy_a_permission('produits.lire'))
);

ALTER POLICY produits_suppression_proprietaire ON public.produits
USING (
  (
    (SELECT auth.uid()) = vendeur_id
    OR EXISTS (
      SELECT 1
      FROM public.profils p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = 'admin'
    )
  )
  AND NOT (SELECT public.rocy_compte_est_bloque())
);

ALTER POLICY "Lire son profil" ON public.profils
USING ((SELECT auth.uid()) = id);

ALTER POLICY "Modifier son profil" ON public.profils
USING ((SELECT auth.uid()) = id)
WITH CHECK ((SELECT auth.uid()) = id);

ALTER POLICY "User crée son profil" ON public.profils
WITH CHECK ((SELECT auth.uid()) = id);

ALTER POLICY retraits_lecture_vendeur ON public.retraits
USING (
  vendeur_id = (SELECT auth.uid())
  OR user_id = (SELECT auth.uid())
);

ALTER POLICY "Gestion collaborateurs principal" ON public.rocy_collaborateurs
USING ((SELECT auth.uid()) = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid)
WITH CHECK ((SELECT auth.uid()) = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid);

ALTER POLICY rocy_historique_administratif_admin_principal_select
ON public.rocy_historique_administratif
USING ((SELECT auth.uid()) = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid);

REVOKE ALL ON FUNCTION public.rocy_annuler_demandes_tel_obsoletes()
FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rocy_invalider_verification_tel_avant_changement()
FROM PUBLIC, anon, authenticated, service_role;
