DO $migration$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='profils_type_vendeur_check' AND conrelid='public.profils'::regclass) THEN
    ALTER TABLE public.profils ADD CONSTRAINT profils_type_vendeur_check CHECK(type_vendeur IN ('particulier','entreprise'));
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='profils_type_vendeur_values_check' AND conrelid='public.profils'::regclass) THEN
    ALTER TABLE public.profils ADD CONSTRAINT profils_type_vendeur_values_check CHECK(type_vendeur IN ('particulier','entreprise'));
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='profils_acheteur_particulier_check' AND conrelid='public.profils'::regclass) THEN
    ALTER TABLE public.profils ADD CONSTRAINT profils_acheteur_particulier_check CHECK(role<>'acheteur' OR type_vendeur='particulier');
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='produits_type_vendeur_values_check' AND conrelid='public.produits'::regclass) THEN
    ALTER TABLE public.produits ADD CONSTRAINT produits_type_vendeur_values_check CHECK(type_vendeur IN ('particulier','entreprise'));
  END IF;
END
$migration$;
