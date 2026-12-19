-- Rétablit les contrôles RLS nécessaires aux médias privés des conversations
-- et aux preuves privées de règlement des litiges.

GRANT SELECT ON TABLE public.produits TO authenticated;
GRANT SELECT ON TABLE public.rocy_reglements_litiges TO authenticated;

DROP POLICY IF EXISTS rocy_reglements_litiges_lecture_autorisee
  ON public.rocy_reglements_litiges;

CREATE POLICY rocy_reglements_litiges_lecture_autorisee
ON public.rocy_reglements_litiges
FOR SELECT
TO authenticated
USING (
  public.rocy_a_permission('remboursements.traiter')
  OR public.rocy_a_permission('litiges.lire')
  OR public.rocy_a_permission('litiges.instruire')
  OR public.rocy_a_permission('litiges.traiter')
);
