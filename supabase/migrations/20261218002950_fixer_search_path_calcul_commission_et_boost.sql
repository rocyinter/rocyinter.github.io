-- Fixe un search_path explicite pour éviter les résolutions d'objets
-- dépendantes du chemin de recherche de la session.
-- Aucune logique métier ni aucun privilège n'est modifié.

ALTER FUNCTION public.calculer_commission(bigint)
  SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.creer_boost_auto(uuid, uuid)
  SET search_path = pg_catalog, public, pg_temp;
