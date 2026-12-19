-- Normalise les annonces historiques : la photo existante devient la première photo de galerie.
UPDATE public.produits p
SET photos = COALESCE(
      NULLIF(p.photos, ARRAY[]::text[]),
      (
        SELECT COALESCE(array_agg(x.url ORDER BY x.ord), ARRAY[]::text[])
        FROM (
          SELECT DISTINCT ON (u.url) u.url, u.ord
          FROM unnest(ARRAY[p.photo, p.photo_url, p.image, p.image_url]) WITH ORDINALITY AS u(url, ord)
          WHERE NULLIF(BTRIM(u.url), '') IS NOT NULL
          ORDER BY u.url, u.ord
          LIMIT 3
        ) x
      )
    )
WHERE COALESCE(cardinality(p.photos), 0) = 0
  AND EXISTS (
    SELECT 1 FROM unnest(ARRAY[p.photo, p.photo_url, p.image, p.image_url]) u(url)
    WHERE NULLIF(BTRIM(u.url), '') IS NOT NULL
  );

UPDATE public.produits SET images = photos
WHERE COALESCE(cardinality(images), 0) = 0 AND COALESCE(cardinality(photos), 0) > 0;
UPDATE public.produits SET image_urls = photos
WHERE COALESCE(cardinality(image_urls), 0) = 0 AND COALESCE(cardinality(photos), 0) > 0;

CREATE OR REPLACE FUNCTION public.rocy_publier_produit_avec_photos(
  p_nom text, p_prix bigint, p_categorie text, p_ville text,
  p_livraison text, p_description text, p_photo text, p_photos text[]
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
DECLARE v_id bigint; v_photos text[] := COALESCE(p_photos, ARRAY[]::text[]);
BEGIN
  IF cardinality(v_photos) > 3 OR EXISTS (
    SELECT 1 FROM unnest(v_photos) AS u(url) WHERE NULLIF(BTRIM(u.url), '') IS NULL
  ) THEN RAISE EXCEPTION 'Une annonce peut contenir au maximum trois photos valides.'; END IF;
  v_id := public.rocy_publier_produit(
    p_nom,p_prix,p_categorie,p_ville,p_livraison,p_description,COALESCE(v_photos[1],p_photo)
  );
  UPDATE public.produits SET photos=v_photos,images=v_photos,image_urls=v_photos,
    photo=v_photos[1],photo_url=v_photos[1],image=v_photos[1]
  WHERE id=v_id AND (vendeur_id=auth.uid() OR user_id=auth.uid());
  IF NOT FOUND THEN RAISE EXCEPTION 'Impossible d’enregistrer la galerie du produit.'; END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rocy_modifier_produit_avec_photos(
  p_id bigint,p_nom text,p_prix bigint,p_categorie text,p_ville text,
  p_livraison text,p_description text,p_photo text,p_photos text[]
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
DECLARE v_id bigint; v_photos text[] := COALESCE(p_photos, ARRAY[]::text[]);
BEGIN
  IF cardinality(v_photos) > 3 OR EXISTS (
    SELECT 1 FROM unnest(v_photos) AS u(url) WHERE NULLIF(BTRIM(u.url), '') IS NULL
  ) THEN RAISE EXCEPTION 'Une annonce peut contenir au maximum trois photos valides.'; END IF;
  v_id := public.rocy_modifier_produit(
    p_id,p_nom,p_prix,p_categorie,p_ville,p_livraison,p_description,COALESCE(v_photos[1],p_photo)
  );
  UPDATE public.produits SET photos=v_photos,images=v_photos,image_urls=v_photos,
    photo=v_photos[1],photo_url=v_photos[1],image=v_photos[1]
  WHERE id=v_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Impossible d’enregistrer la galerie du produit.'; END IF;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.rocy_publier_produit_avec_photos(text,bigint,text,text,text,text,text,text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_modifier_produit_avec_photos(bigint,text,bigint,text,text,text,text,text,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_publier_produit_avec_photos(text,bigint,text,text,text,text,text,text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_modifier_produit_avec_photos(bigint,text,bigint,text,text,text,text,text,text[]) TO authenticated;

DROP POLICY IF EXISTS "Vendeur upload ses photos produit" ON storage.objects;
CREATE POLICY "Vendeur upload ses photos produit" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='photos-produits' AND (storage.foldername(name))[1]=auth.uid()::text);
DROP POLICY IF EXISTS "Vendeur supprime ses photos produit" ON storage.objects;
CREATE POLICY "Vendeur supprime ses photos produit" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id='photos-produits' AND (storage.foldername(name))[1]=auth.uid()::text);
