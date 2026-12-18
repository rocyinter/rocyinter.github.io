-- Cette ancienne fonction n'utilise pas de clé d'idempotence.
-- Aucun appel applicatif actif ne l'utilise : les flux actuels passent par
-- rocy_attribuer_avantage_paiement_v2 et le webhook sécurisé.
-- On retire donc l'exécution aux utilisateurs authentifiés pour empêcher
-- une attribution répétée directe. Le propriétaire et service_role gardent
-- la capacité technique nécessaire aux opérations internes.
REVOKE EXECUTE ON FUNCTION public.rocy_attribuer_avantage_paiement(uuid, text, integer, bigint, integer) FROM authenticated;
