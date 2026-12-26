CREATE OR REPLACE FUNCTION public.rocy_sync_prix_legacy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.prix_montant IS NULL OR NEW.prix_montant = 0 THEN
      NEW.prix_montant := NEW.prix::numeric;
      NEW.devise_prix := 'XOF';
    ELSE
      NEW.devise_prix := COALESCE(NULLIF(upper(NEW.devise_prix),''),'XOF');
    END IF;
  ELSIF NEW.prix IS DISTINCT FROM OLD.prix
        AND NEW.prix_montant IS NOT DISTINCT FROM OLD.prix_montant THEN
    NEW.prix_montant := NEW.prix::numeric;
    NEW.devise_prix := 'XOF';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rocy_sync_prix_legacy_trigger ON public.produits;
CREATE TRIGGER rocy_sync_prix_legacy_trigger
BEFORE INSERT OR UPDATE OF prix ON public.produits
FOR EACH ROW EXECUTE FUNCTION public.rocy_sync_prix_legacy();
