-- Tous les collaborateurs actifs, ainsi que l'administrateur principal,
-- peuvent consulter et modérer les annonces (valider, refuser, suspendre/réactiver).
CREATE OR REPLACE FUNCTION public.rocy_a_permission(p_permission text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actif boolean;
  v_permissions jsonb;
  v_config jsonb;
BEGIN
  IF p_permission IS NULL THEN
    RETURN false;
  END IF;

  v_config := public.rocy_configuration_permissions_collaborateur();

  IF NOT COALESCE((v_config->'permissions_autorisees') ? p_permission, false) THEN
    RETURN false;
  END IF;

  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF auth.uid() = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RETURN true;
  END IF;

  IF public.rocy_compte_est_bloque() THEN
    RETURN false;
  END IF;

  SELECT c.actif, c.permissions
  INTO v_actif, v_permissions
  FROM public.rocy_collaborateurs c
  WHERE c.user_id = auth.uid();

  IF NOT FOUND OR v_actif IS DISTINCT FROM true THEN
    RETURN false;
  END IF;

  IF p_permission IN ('produits.lire','produits.valider','produits.refuser','produits.signaler') THEN
    RETURN true;
  END IF;

  RETURN COALESCE(
    v_permissions @> jsonb_build_object(p_permission, true),
    false
  );
END;
$function$;
