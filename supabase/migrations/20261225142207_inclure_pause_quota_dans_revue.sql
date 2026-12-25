-- ROCYINTER — inclure les annonces en pause quota dans la revue des modifications
CREATE OR REPLACE FUNCTION public.rocy_admin_lister_annonces_multidevise_v2()
RETURNS SETOF jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT public.rocy_admin_verifier_permission_annonces('produits.lire') THEN
    RAISE EXCEPTION 'Permission insuffisante pour consulter les annonces.';
  END IF;
  RETURN QUERY
  SELECT jsonb_build_object(
    'id',p.id,'nom',p.nom,'titre',p.titre,'prix',p.prix,
    'prix_montant',p.prix_montant,'devise_prix',p.devise_prix,
    'ville',p.ville,'categorie',p.categorie,'description',p.description,
    'photo',p.photo,'photo_url',p.photo_url,'photos',p.photos,
    'statut',p.statut,'motif_refus',p.motif_refus,'motif_suspension',p.motif_suspension,
    'vendeur_nom',p.vendeur_nom,'nom_vendeur',p.nom_vendeur,
    'nom_entreprise',p.nom_entreprise,'type_vendeur',p.type_vendeur,
    'created_at',p.created_at,'etat_produit',p.etat_produit,
    'mode_disponibilite',p.mode_disponibilite,'quantite_stock',p.quantite_stock,
    'valide_par',p.valide_par,'valide_le',p.valide_le,
    'revision_en_attente',p.revision_en_attente,
    'revision_en_attente_id',p.revision_en_attente_id,
    'revision_proposee',(SELECT r.donnees_proposees FROM public.rocy_revisions_annonces r WHERE r.id=p.revision_en_attente_id AND r.statut='en_attente')
  )
  FROM public.produits p
  WHERE p.statut IN ('en_attente_validation','en_ligne','en_pause_quota','refusee','suspendue')
  ORDER BY CASE WHEN p.statut='en_attente_validation' THEN 0 WHEN p.revision_en_attente THEN 1 ELSE 2 END,
           p.created_at DESC NULLS LAST
  LIMIT 500;
END;
$$;
