-- Neutraliser les anciennes RPC qui ne sont plus utilisées par les pages ROCYINTER.
-- Les fonctions sont conservées en base pour préserver l'historique et les éventuelles
-- dépendances internes, mais elles ne sont plus exposées au rôle authenticated.
REVOKE EXECUTE ON FUNCTION public.rocy_admin_changer_retrait(uuid, text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.rocy_attribuer_avantage_manuel(uuid, text, integer, bigint, integer, integer, text, text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.rocy_attribuer_avantage_manuel_v2(uuid, text, integer, bigint, integer, integer, text, text) FROM authenticated;
