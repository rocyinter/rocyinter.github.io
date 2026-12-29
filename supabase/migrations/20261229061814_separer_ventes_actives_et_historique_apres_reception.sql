-- Une vente quitte les commandes actives dès que l'acheteur confirme la réception.
-- Elle reste consultable dans rocy_vendeur_historique_ventes().
CREATE OR REPLACE FUNCTION public.rocy_vendeur_mes_commandes()
RETURNS SETOF public.commandes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Connexion obligatoire.';
  END IF;

  RETURN QUERY
  SELECT c.*
  FROM public.commandes c
  WHERE c.vendeur_id = auth.uid()
    AND c.archivee_admin_at IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.rocy_confirmations_reception r
      WHERE r.commande_id = c.id
        AND r.acheteur_id = c.acheteur_id
    )
  ORDER BY c.created_at DESC;
END;
$function$;
