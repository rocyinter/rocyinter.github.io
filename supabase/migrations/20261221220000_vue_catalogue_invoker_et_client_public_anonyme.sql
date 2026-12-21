-- ROCYINTER: expose the public catalogue through an invoker view and anonymous-only access.
-- Authenticated clients use a separate anonymous client for public catalogue reads.
ALTER VIEW public.rocy_catalogue_public
  SET (security_invoker = true, security_barrier = true);
ALTER VIEW public.rocy_catalogue_public OWNER TO postgres;

REVOKE ALL PRIVILEGES ON TABLE public.rocy_catalogue_public
  FROM PUBLIC, authenticated;
GRANT SELECT ON TABLE public.rocy_catalogue_public TO anon;

-- Anonymous users can read only public catalogue columns, and only online products.
REVOKE ALL PRIVILEGES ON TABLE public.produits FROM PUBLIC, anon;
REVOKE SELECT (
  id, nom, prix, description, ville, photo, photos, categorie,
  nom_vendeur, created_at, boost_fin, boost_debut, fin_pro_vendeur,
  statut, nom_entreprise, type_vendeur
) ON TABLE public.produits FROM PUBLIC, anon;

GRANT SELECT (
  id, nom, prix, description, ville, photo, photos, categorie,
  nom_vendeur, created_at, boost_fin, boost_debut, fin_pro_vendeur,
  statut, nom_entreprise, type_vendeur
) ON TABLE public.produits TO anon;

DROP POLICY IF EXISTS produits_lecture_publique_anon ON public.produits;
CREATE POLICY produits_lecture_publique_anon
  ON public.produits
  FOR SELECT
  TO anon
  USING (statut = 'en_ligne');

-- Drop grants/objects while postgres still has the temporary role membership.
DROP OWNED BY rocy_catalogue_reader;
REVOKE rocy_catalogue_reader FROM postgres;
DROP ROLE rocy_catalogue_reader;

COMMENT ON VIEW public.rocy_catalogue_public IS
  'Catalogue public en lecture invoker : accès anonyme limité aux colonnes publiques et aux produits en ligne.';
