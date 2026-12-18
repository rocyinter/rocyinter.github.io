UPDATE public.rocy_collaborateurs
SET permissions = COALESCE(permissions,'{}'::jsonb) || jsonb_build_object(
  'kyc.gerer', true,
  'telephones.verifier', true
)
WHERE actif IS TRUE
  AND role IN ('gestionnaire_financier','service_client');