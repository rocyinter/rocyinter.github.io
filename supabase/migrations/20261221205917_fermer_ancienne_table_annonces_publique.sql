-- Table historique non utilisée par le catalogue ROCYINTER actuel.
-- Les annonces publiques passent désormais par rocy_catalogue_public.
-- Cette table contient notamment des coordonnées vendeur et ne doit pas être
-- lisible directement par les rôles clients.
REVOKE ALL ON TABLE public.annonces FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Tout le monde peut créer" ON public.annonces;
DROP POLICY IF EXISTS "Tout le monde peut voir" ON public.annonces;
COMMENT ON TABLE public.annonces IS 'Legacy table with no direct client access. The current public marketplace catalogue is served by public.rocy_catalogue_public.';
