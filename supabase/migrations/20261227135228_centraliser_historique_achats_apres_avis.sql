CREATE OR REPLACE FUNCTION public.rocy_acheteur_mes_commandes()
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
  WHERE c.acheteur_id = auth.uid()
    AND COALESCE(c.masquee_acheteur, false) = false
    AND c.archivee_admin_at IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.rocy_avis_vendeurs a
      WHERE a.commande_id = c.id
        AND a.acheteur_id = auth.uid()
    )
  ORDER BY c.created_at DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_historique_achats()
RETURNS SETOF public.commandes
LANGUAGE plpgsql
STABLE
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
  JOIN public.rocy_confirmations_reception r
    ON r.commande_id = c.id
   AND r.acheteur_id = c.acheteur_id
  JOIN public.rocy_avis_vendeurs a
    ON a.commande_id = c.id
   AND a.acheteur_id = auth.uid()
  WHERE c.acheteur_id = auth.uid()
    AND COALESCE(c.masquee_acheteur, false) = false
    AND c.archivee_admin_at IS NULL
  ORDER BY r.created_at DESC, c.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_acheteur_historique_achats() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rocy_acheteur_historique_achats() FROM anon;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_historique_achats() TO authenticated;
