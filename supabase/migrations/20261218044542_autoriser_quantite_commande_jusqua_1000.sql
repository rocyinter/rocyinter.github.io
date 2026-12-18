DO $migration$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef('public.rocy_acheteur_creer_commande(bigint,text,integer)'::regprocedure)
  INTO v_definition;

  IF position('p_qty > 50' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'La définition actuelle ne contient pas la limite attendue p_qty > 50 ; migration interrompue.';
  END IF;

  v_definition := replace(v_definition, 'p_qty > 50', 'p_qty > 1000');
  v_definition := replace(v_definition, 'Produit ou quantité invalide.', 'Produit ou quantité invalide (quantité autorisée : 1 à 1000).');

  EXECUTE v_definition;
END
$migration$;