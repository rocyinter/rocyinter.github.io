
WITH config AS MATERIALIZED (
  SELECT public.rocy_configuration_permissions_collaborateur()->'permissions_par_role' AS presets
),
avant AS MATERIALIZED (
  SELECT c.user_id, c.role, c.permissions AS anciennes_permissions, c.actif
  FROM public.rocy_collaborateurs c, config
  WHERE c.role <> 'admin_secondaire'
    AND c.permissions IS DISTINCT FROM config.presets->c.role
  FOR UPDATE
),
maj AS (
  UPDATE public.rocy_collaborateurs c
  SET permissions = config.presets->c.role,
      updated_at = now()
  FROM config, avant
  WHERE c.user_id = avant.user_id
  RETURNING c.user_id, c.role, c.permissions AS nouvelles_permissions, c.actif
)
INSERT INTO public.rocy_historique_administratif (
  acteur_id, collaborateur_id, action, resultat, details, source
)
SELECT
  '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid,
  maj.user_id,
  'collaborateur_modifie',
  'permissions_alignees_sur_configuration_centrale',
  jsonb_build_object(
    'collaborateur_id', maj.user_id,
    'ancien_role', avant.role,
    'nouveau_role', maj.role,
    'anciennes_permissions', avant.anciennes_permissions,
    'nouvelles_permissions', maj.nouvelles_permissions,
    'ancien_actif', avant.actif,
    'nouvel_actif', maj.actif,
    'collaborateur_existant', true
  ),
  'migration_alignement_permissions'
FROM maj
JOIN avant ON avant.user_id = maj.user_id;
