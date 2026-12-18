-- ROCYINTER : fusionner les politiques SELECT permissives équivalentes sans changer les droits.
DROP POLICY IF EXISTS commandes_lecture_acheteur ON public.commandes;
DROP POLICY IF EXISTS commandes_lecture_vendeur ON public.commandes;
DROP POLICY IF EXISTS commandes_lecture_admin ON public.commandes;
CREATE POLICY commandes_lecture_authentifiee
ON public.commandes
FOR SELECT TO authenticated
USING (
  acheteur_id = (SELECT auth.uid())
  OR vendeur_id = (SELECT auth.uid())
  OR (SELECT public.rocy_a_permission('commandes.lire'))
);

DROP POLICY IF EXISTS paiements_lecture_vendeur ON public.paiements;
DROP POLICY IF EXISTS paiements_lecture_admin ON public.paiements;
CREATE POLICY paiements_lecture_authentifiee
ON public.paiements
FOR SELECT TO authenticated
USING (
  vendeur_id = (SELECT auth.uid())::text
  OR (SELECT public.rocy_a_permission('paiements.lire'))
);

DROP POLICY IF EXISTS retraits_lecture_vendeur ON public.retraits;
DROP POLICY IF EXISTS retraits_lecture_admin ON public.retraits;
CREATE POLICY retraits_lecture_authentifiee
ON public.retraits
FOR SELECT TO authenticated
USING (
  vendeur_id = (SELECT auth.uid())
  OR user_id = (SELECT auth.uid())
  OR (SELECT public.rocy_a_permission('retraits.lire'))
);
