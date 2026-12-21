-- Separate public product projection from private seller/admin reads.
-- A NOLOGIN BYPASSRLS owner with column-level SELECT owns the public view.
DO $role$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='rocy_catalogue_reader') THEN
    CREATE ROLE rocy_catalogue_reader NOLOGIN NOINHERIT BYPASSRLS;
  ELSE
    ALTER ROLE rocy_catalogue_reader NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
END;
$role$;

GRANT rocy_catalogue_reader TO postgres;
GRANT USAGE ON SCHEMA public TO rocy_catalogue_reader;
GRANT CREATE ON SCHEMA public TO rocy_catalogue_reader;
GRANT SELECT (
  id,nom,prix,description,ville,photo,photos,categorie,nom_vendeur,
  created_at,boost_fin,boost_debut,fin_pro_vendeur,nom_entreprise,type_vendeur,statut
) ON TABLE public.produits TO rocy_catalogue_reader;

CREATE OR REPLACE VIEW public.rocy_catalogue_public
WITH (security_invoker=false, security_barrier=true)
AS
SELECT
  id,nom,prix,description,ville,photo,photos,categorie,nom_vendeur,
  created_at,boost_fin,boost_debut,fin_pro_vendeur,
  CASE
    WHEN fin_pro_vendeur > now()
      AND COALESCE(boost_debut,'-infinity'::timestamptz) <= now()
      AND boost_fin > now() THEN 0
    WHEN fin_pro_vendeur > now() THEN 1
    WHEN COALESCE(boost_debut,'-infinity'::timestamptz) <= now()
      AND boost_fin > now() THEN 2
    ELSE 3
  END::smallint AS priorite_catalogue,
  nom_entreprise,type_vendeur
FROM public.produits p
WHERE statut='en_ligne';

ALTER VIEW public.rocy_catalogue_public OWNER TO rocy_catalogue_reader;
REVOKE CREATE ON SCHEMA public FROM rocy_catalogue_reader;
GRANT SELECT ON TABLE public.rocy_catalogue_public TO anon,authenticated;

COMMENT ON ROLE rocy_catalogue_reader IS 'NOLOGIN least-privilege owner for the public product catalogue view; BYPASSRLS with SELECT on public catalogue columns only.';
COMMENT ON VIEW public.rocy_catalogue_public IS 'Public projection of published products only. Owned by a NOLOGIN BYPASSRLS role with SELECT privileges limited to catalogue columns; private seller, contact and financial fields are excluded.';

REVOKE ALL ON TABLE public.produits FROM PUBLIC,anon;
REVOKE SELECT (
  id,nom,prix,description,ville,photo,photos,categorie,nom_vendeur,
  created_at,boost_fin,boost_debut,fin_pro_vendeur,nom_entreprise,type_vendeur,statut
) ON TABLE public.produits FROM PUBLIC,anon;

DROP POLICY IF EXISTS produits_lecture_publique_anon ON public.produits;
DROP POLICY IF EXISTS produits_lecture_authentifiee ON public.produits;

CREATE POLICY produits_lecture_authentifiee
ON public.produits
FOR SELECT
TO authenticated
USING (
  vendeur_id = (SELECT auth.uid())
  OR user_id = (SELECT auth.uid())
  OR (SELECT public.rocy_a_permission('produits.lire'))
);
