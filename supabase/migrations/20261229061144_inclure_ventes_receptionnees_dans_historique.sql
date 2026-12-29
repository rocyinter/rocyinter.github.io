-- Conserver toutes les ventes du compte, y compris après confirmation de réception.
-- Les ventes archivées par l'administration restent exclues.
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
  ORDER BY c.created_at DESC;
END;
$function$;
