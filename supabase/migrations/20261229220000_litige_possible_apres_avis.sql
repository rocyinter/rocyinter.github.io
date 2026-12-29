-- Permettre à l'acheteur de signaler un litige depuis son historique
-- après publication de l'avis, tant que les 24 h suivant la réception ne sont pas écoulées.
CREATE OR REPLACE FUNCTION public.rocy_acheteur_historique_achats_litiges()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'commande',to_jsonb(c),
      'reception_confirmee_le',r.created_at,
      'litige_actif',EXISTS(
        SELECT 1 FROM public.rocy_litiges l
        WHERE l.commande_id=c.id AND l.acheteur_id=v_uid AND l.statut IN ('ouvert','en_examen')
      ),
      'peut_signaler_litige',
        r.created_at <= now()
        AND r.created_at >= now()-interval '24 hours'
        AND t.statut_escrow='fonds_bloques'
        AND t.date_paiement IS NOT NULL
        AND m.statut='en_attente'
        AND NOT EXISTS(
          SELECT 1 FROM public.rocy_litiges l
          WHERE l.commande_id=c.id AND l.acheteur_id=v_uid AND l.statut IN ('ouvert','en_examen')
        )
    ) ORDER BY r.created_at DESC,c.created_at DESC
  ),'[]'::jsonb)
  INTO v_rows
  FROM public.commandes c
  JOIN public.rocy_confirmations_reception r
    ON r.commande_id=c.id AND r.acheteur_id=c.acheteur_id
  JOIN public.rocy_avis_vendeurs a
    ON a.commande_id=c.id AND a.acheteur_id=v_uid
  JOIN public.transactions t
    ON t.commande_id=c.id AND t.acheteur_id=v_uid AND t.vendeur_id=c.vendeur_id
  JOIN public.rocy_mouvements_vendeurs m
    ON m.transaction_id=t.id AND m.commande_id=c.id AND m.vendeur_id=c.vendeur_id
   AND m.type_mouvement='credit_vente'
  WHERE c.acheteur_id=v_uid
    AND COALESCE(c.masquee_acheteur,false)=false
    AND c.archivee_admin_at IS NULL;

  RETURN v_rows;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_acheteur_historique_achats_litiges() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rocy_acheteur_historique_achats_litiges() FROM anon;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_historique_achats_litiges() TO authenticated;
