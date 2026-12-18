
CREATE POLICY rocy_historique_administratif_admin_principal_select
ON public.rocy_historique_administratif
FOR SELECT
TO authenticated
USING (auth.uid() = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid);

GRANT SELECT ON TABLE public.rocy_historique_administratif TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_lire_historique_administratif(p_limite integer DEFAULT 100)
RETURNS TABLE (
  id uuid,
  acteur_id uuid,
  collaborateur_id uuid,
  action text,
  resultat text,
  details jsonb,
  created_at timestamptz,
  source text
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Accès refusé : administrateur principal uniquement.';
  END IF;

  RETURN QUERY
  SELECT h.id, h.acteur_id, h.collaborateur_id, h.action, h.resultat,
         h.details, h.created_at, h.source
  FROM public.rocy_historique_administratif h
  ORDER BY h.created_at DESC, h.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limite, 100), 1), 200);
END;
$function$;
