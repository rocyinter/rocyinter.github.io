-- Le catalogue public est servi par rocy_catalogue_public.
-- Les visiteurs anonymes ne doivent plus lire directement toutes les colonnes de produits.
-- Les colonnes ci-dessous sont uniquement celles nécessaires à la vue publique
-- et à son filtre RLS (statut).

REVOKE SELECT ON TABLE public.produits FROM anon;

GRANT SELECT (
  id,
  nom,
  prix,
  description,
  ville,
  photo,
  photos,
  categorie,
  nom_vendeur,
  created_at,
  boost_fin,
  boost_debut,
  fin_pro_vendeur,
  nom_entreprise,
  type_vendeur,
  statut
) ON TABLE public.produits TO anon;

GRANT SELECT ON TABLE public.rocy_catalogue_public TO anon, authenticated;
