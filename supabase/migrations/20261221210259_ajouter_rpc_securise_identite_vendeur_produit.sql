-- Returns only the public seller identifier for a published product.
-- Clients use this RPC instead of selecting private columns from public.produits.
CREATE OR REPLACE FUNCTION public.rocy_lire_vendeur_produit(p_produit_id bigint)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
  v_vendeur_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Connexion requise.';
  END IF;
  IF p_produit_id IS NULL OR p_produit_id <= 0 THEN
    RAISE EXCEPTION 'Identifiant de produit invalide.';
  END IF;

  SELECT COALESCE(p.vendeur_id,p.user_id)
  INTO v_vendeur_id
  FROM public.produits p
  WHERE p.id=p_produit_id
    AND p.statut='en_ligne';

  IF NOT FOUND OR v_vendeur_id IS NULL THEN
    RAISE EXCEPTION 'Produit public ou vendeur introuvable.';
  END IF;

  RETURN v_vendeur_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_lire_vendeur_produit(bigint)
FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_lire_vendeur_produit(bigint)
TO authenticated;

COMMENT ON FUNCTION public.rocy_lire_vendeur_produit(bigint)
IS 'Returns only the seller UUID of a published product to authenticated users. Used to start a conversation without exposing private product columns.';
