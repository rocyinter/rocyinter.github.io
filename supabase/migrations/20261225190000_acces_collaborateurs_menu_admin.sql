-- Accès commun à la consultation des annonces et évaluations pour tous les collaborateurs admin actifs.
-- Les opérations de validation/modification restent soumises à leurs permissions propres.

CREATE OR REPLACE FUNCTION public.rocy_est_collaborateur_admin_actif()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
  SELECT
    COALESCE((a->>'est_admin_principal')::boolean,false)
    OR (
      COALESCE((a->>'connecte')::boolean,false)
      AND COALESCE((a->>'actif')::boolean,false)
      AND NOT COALESCE((a->>'compte_bloque')::boolean,true)
      AND a->>'role' = ANY (ARRAY[
        'admin_secondaire',
        'gestionnaire_annonces',
        'gestionnaire_commandes',
        'gestionnaire_financier',
        'service_client'
      ])
    )
  FROM (SELECT public.rocy_mes_acces() AS a) s;
$function$;

REVOKE ALL ON FUNCTION public.rocy_est_collaborateur_admin_actif() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_est_collaborateur_admin_actif() TO authenticated;

DO $migration$
DECLARE
  v_name text;
  v_def text;
  v_old text;
  v_new text;
  v_count integer;
BEGIN
  -- Lecture des annonces, compteurs et historique : tous les collaborateurs admin actifs.
  FOREACH v_name IN ARRAY ARRAY[
    'rocy_admin_lister_annonces_multidevise_v2',
    'rocy_admin_compteurs_annonces',
    'rocy_admin_lister_historique_moderation'
  ] LOOP
    SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname=v_name;
    IF v_def IS NULL THEN
      RAISE EXCEPTION 'Fonction manquante : %',v_name;
    END IF;
    v_old := 'IF NOT public.rocy_admin_verifier_permission_annonces(''produits.lire'') THEN';
    v_new := 'IF NOT public.rocy_est_collaborateur_admin_actif() THEN';
    IF position(v_old in v_def)=0 THEN
      RAISE EXCEPTION 'Condition de lecture inattendue dans %',v_name;
    END IF;
    EXECUTE replace(v_def,v_old,v_new);
  END LOOP;

  -- Consultation des évaluations et identité des acheteurs : même périmètre de collaborateurs.
  FOREACH v_name IN ARRAY ARRAY[
    'rocy_admin_lister_vendeurs_notes',
    'rocy_admin_lire_avis_vendeur'
  ] LOOP
    SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname=v_name;
    IF v_def IS NULL THEN
      RAISE EXCEPTION 'Fonction manquante : %',v_name;
    END IF;
    v_old := E'IF NOT (\n    COALESCE((public.rocy_mes_acces()->>''est_admin_principal'')::boolean,false)\n    OR public.rocy_a_permission(''commandes.lire'')\n  ) THEN';
    v_new := 'IF NOT public.rocy_est_collaborateur_admin_actif() THEN';
    IF position(v_old in v_def)=0 THEN
      RAISE EXCEPTION 'Condition de lecture inattendue dans %',v_name;
    END IF;
    EXECUTE replace(v_def,v_old,v_new);
  END LOOP;
END;
$migration$;
