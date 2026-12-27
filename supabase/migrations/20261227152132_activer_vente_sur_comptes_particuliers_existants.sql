-- Tous les comptes particuliers peuvent désormais acheter et vendre.
-- Les administrateurs conservent leur rôle privilégié.
UPDATE public.profils
SET role = 'vendeur'
WHERE role = 'acheteur'
  AND type_vendeur = 'particulier';
