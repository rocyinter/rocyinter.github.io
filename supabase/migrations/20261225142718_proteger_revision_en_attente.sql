-- ROCYINTER — protéger les révisions en attente contre une suppression de l'annonce
CREATE OR REPLACE FUNCTION public.rocy_bloquer_suppression_revision_en_attente()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF OLD.revision_en_attente IS TRUE THEN
    RAISE EXCEPTION 'Cette annonce possède une modification en cours de vérification. Attendez la décision de l’équipe avant de la supprimer.';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_bloquer_suppression_revision_en_attente() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_rocy_bloquer_suppression_revision_en_attente ON public.produits;
CREATE TRIGGER trg_rocy_bloquer_suppression_revision_en_attente
BEFORE DELETE ON public.produits
FOR EACH ROW
EXECUTE FUNCTION public.rocy_bloquer_suppression_revision_en_attente();
