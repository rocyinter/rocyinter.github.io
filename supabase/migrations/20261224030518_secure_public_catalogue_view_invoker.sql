grant select (
  id, nom, prix, description, ville, photo, photos, categorie,
  nom_vendeur, created_at, boost_fin, boost_debut, fin_pro_vendeur,
  nom_entreprise, type_vendeur, prix_montant, devise_prix, statut
) on public.produits to anon;

alter view public.rocy_catalogue_public
  set (security_invoker = true);

revoke all on function public.rocy_sync_prix_legacy()
  from public, anon, authenticated;
