CREATE OR REPLACE FUNCTION public.rocy_admin_lister_annonces_multidevise()
RETURNS TABLE(
 id bigint,nom text,titre text,prix bigint,prix_produit numeric,
 prix_montant numeric,devise_prix text,ville text,categorie text,
 description text,photo text,photo_url text,photos text[],statut text,
 motif_refus text,vendeur_nom text,nom_vendeur text,created_at timestamptz,
 motif_suspension text,nom_entreprise text,type_vendeur text
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
 IF NOT (
   COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
   OR EXISTS (
     SELECT 1 FROM public.rocy_collaborateurs c
     JOIN public.profils pr ON pr.id=c.user_id
     WHERE c.user_id=v_uid AND c.actif IS TRUE
       AND COALESCE(pr.compte_bloque,false)=false
   )
 ) THEN RAISE EXCEPTION 'Accès réservé aux administrateurs et collaborateurs actifs.'; END IF;
 RETURN QUERY
 SELECT p.id,p.nom,p.titre,p.prix,p.prix_produit,p.prix_montant,p.devise_prix,
        p.ville,p.categorie,p.description,p.photo,p.photo_url,p.photos,p.statut,
        p.motif_refus,p.vendeur_nom,p.nom_vendeur,p.created_at,p.motif_suspension,
        p.nom_entreprise,p.type_vendeur
 FROM public.produits p
 WHERE p.statut IN ('en_ligne','refusee','suspendue')
 ORDER BY p.created_at DESC NULLS LAST LIMIT 500;
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_admin_lister_annonces_multidevise() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_annonces_multidevise() TO authenticated;
