-- ROCYINTER — conserver le catalogue public en SECURITY INVOKER après ajout des champs stock
GRANT SELECT (etat_produit,mode_disponibilite,quantite_stock)
ON TABLE public.produits TO anon;

DROP POLICY IF EXISTS produits_lecture_publique_anon ON public.produits;
CREATE POLICY produits_lecture_publique_anon
ON public.produits
FOR SELECT
TO anon
USING (
  statut='en_ligne'
  AND (quantite_stock IS NULL OR quantite_stock>0)
);

ALTER VIEW public.rocy_catalogue_public SET (security_invoker=true);
NOTIFY pgrst, 'reload schema';
