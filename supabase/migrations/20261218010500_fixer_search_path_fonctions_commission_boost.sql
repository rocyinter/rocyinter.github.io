-- ROCYINTER — Fixer explicitement le search_path de deux fonctions
-- Les fonctions sont SECURITY INVOKER ; leurs corps et leurs ACL restent inchangés.
-- La configuration est déjà présente en production ; cette migration versionne
-- le correctif pour garder GitHub et l'historique du projet cohérents.

ALTER FUNCTION public.calculer_commission(bigint)
  SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.creer_boost_auto(uuid, uuid)
  SET search_path = pg_catalog, public, pg_temp;
