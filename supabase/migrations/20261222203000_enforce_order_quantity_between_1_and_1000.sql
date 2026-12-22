-- Enforce the marketplace order quantity range at the database layer.
-- Existing rows were checked before applying this migration.

ALTER TABLE public.commandes
  ALTER COLUMN qty SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.commandes'::regclass
      AND conname = 'commandes_qty_between_1_and_1000'
  ) THEN
    ALTER TABLE public.commandes
      ADD CONSTRAINT commandes_qty_between_1_and_1000
      CHECK (qty BETWEEN 1 AND 1000);
  END IF;
END
$$;
