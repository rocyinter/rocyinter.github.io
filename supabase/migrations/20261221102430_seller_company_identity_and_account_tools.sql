-- Identité commerciale des vendeurs entreprise.
ALTER TABLE public.profils
  ADD COLUMN IF NOT EXISTS type_vendeur text NOT NULL DEFAULT 'particulier',
  ADD COLUMN IF NOT EXISTS nom_entreprise text,
  ADD COLUMN IF NOT EXISTS pays_entreprise text,
  ADD COLUMN IF NOT EXISTS ville_entreprise text,
  ADD COLUMN IF NOT EXISTS telephone_entreprise text,
  ADD COLUMN IF NOT EXISTS email_entreprise text,
  ADD COLUMN IF NOT EXISTS ifu_entreprise text,
  ADD COLUMN IF NOT EXISTS rccm_entreprise text,
  ADD COLUMN IF NOT EXISTS gerant_prenom text,
  ADD COLUMN IF NOT EXISTS gerant_nom text,
  ADD COLUMN IF NOT EXISTS adresse_entreprise text,
  ADD COLUMN IF NOT EXISTS entreprise_statut_kyc text NOT NULL DEFAULT 'non_soumis';

ALTER TABLE public.produits
  ADD COLUMN IF NOT EXISTS nom_entreprise text,
  ADD COLUMN IF NOT EXISTS type_vendeur text NOT NULL DEFAULT 'particulier';
