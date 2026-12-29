-- Correct the overly restrictive action constraint.
-- This audit table records administrative, financial, dispute and buyer receipt events;
-- limiting it to collaborator events prevented buyer receipt confirmation from committing.
ALTER TABLE public.rocy_historique_administratif
  DROP CONSTRAINT IF EXISTS rocy_historique_administratif_action_check;

ALTER TABLE public.rocy_historique_administratif
  ADD CONSTRAINT rocy_historique_administratif_action_check
  CHECK (length(btrim(action)) BETWEEN 1 AND 120);
