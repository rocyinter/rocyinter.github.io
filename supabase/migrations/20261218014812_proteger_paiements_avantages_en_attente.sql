CREATE UNIQUE INDEX IF NOT EXISTS paiements_avantages_une_attente_par_vendeur
ON public.paiements (
  vendeur_uuid,
  (details ->> 'rocy_type_avantage'),
  (COALESCE(details ->> 'rocy_produit_id', ''))
)
WHERE statut_verification = 'en_attente'
  AND details ->> 'rocy_type_avantage' IN ('pro', 'boost');
