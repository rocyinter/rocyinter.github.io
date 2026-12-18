-- Autoriser les pages du marketplace à lire uniquement les champs publics des annonces.
-- Les politiques RLS existantes continuent de limiter les lignes :
-- anon : statut = en_ligne ; authenticated : annonces publiques, propres ou autorisées.
GRANT SELECT (
  id, nom, titre, prix, prix_produit, categorie, ville, livraison, description,
  photo, photo_url, image, image_url, photos, images, photo_vendeur, nom_vendeur,
  stock, vues, created_at, date_creation, statut, boost, booster, est_booste,
  is_boosted, boost_actif, boost_fin, boost_debut, statut_vendeur, abonnement,
  vendeur_id, fin_pro_vendeur
) ON TABLE public.produits TO anon, authenticated;

-- user_id est nécessaire aux filtres de propriété des pages vendeur/publication,
-- mais n'est pas exposé au rôle anon.
GRANT SELECT (user_id) ON TABLE public.produits TO authenticated;
