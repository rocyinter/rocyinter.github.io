-- ROCYINTER: délai d'ouverture du litige à 24 h et base de règlement limitée aux articles.
-- Le délai de sécurité du crédit vendeur (48 h) est volontairement inchangé.
-- Le transporteur a déjà reçu ses frais : ils ne sont ni contestés ni répartis dans le litige.
-- Le contrôle de cohérence du paiement total continue d'inclure les frais de livraison.

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  -- 1) Fenêtre d'ouverture du litige : 24 h après la confirmation de réception.
  SELECT pg_get_functiondef(
    'public.rocy_ouvrir_litige(uuid,text,text)'::regprocedure
  ) INTO v_definition;

  v_old := 'v_confirmation.created_at < now()-interval ''48 hours''';
  v_new := 'v_confirmation.created_at < now()-interval ''24 hours''';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'La condition attendue du délai d''ouverture du litige est introuvable; migration interrompue.';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  v_definition := replace(
    v_definition,
    'Le délai de 48 heures pour ouvrir un litige est dépassé',
    'Le délai de 24 heures pour ouvrir un litige est dépassé'
  );
  EXECUTE v_definition;

  -- 2) Règlement du litige : articles + livraison + frais de service = paiement total.
  --    Seuls les articles entrent dans la répartition retenue/remboursement/vendeur.
  SELECT pg_get_functiondef(
    'public.rocy_traiter_litige_avec_reglement(uuid,text,text,text,bigint,bigint,boolean)'::regprocedure
  ) INTO v_definition;

  v_old := 't.montant_total<>v_prix+COALESCE(t.frais_service_acheteur,0)';
  v_new := 't.montant_total<>v_prix+COALESCE(t.frais_livraison_xof,0)+COALESCE(t.frais_service_acheteur,0)';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Le contrôle actuel du montant payé n''a pas la forme attendue; migration interrompue.';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;

COMMENT ON FUNCTION public.rocy_ouvrir_litige(uuid,text,text) IS
'Ouverture d''un litige par l''acheteur dans les 24 heures suivant la confirmation de réception.';

COMMENT ON FUNCTION public.rocy_traiter_litige_avec_reglement(uuid,text,text,text,bigint,bigint,boolean) IS
'Règlement du litige réparti uniquement sur le prix des articles. Les frais de livraison sont déjà dus au prestataire et sont exclus de la répartition; le contrôle du paiement total les inclut.';
