-- L'ancien overload acceptait une URL arbitraire comme preuve d'expédition.
-- Les clients mobiles et web utilisent désormais l'overload sécurisé à 7 arguments,
-- qui vérifie le fichier privé dans le bucket preuves_expedition.
REVOKE ALL ON FUNCTION public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text)
TO service_role;

COMMENT ON FUNCTION public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text)
IS 'Legacy overload disabled for client roles. Authenticated clients must use the secure 7-argument overload with private Storage proof validation.';
