-- Archivage logique sécurisé : aucune suppression physique des commandes ou transactions.
ALTER TABLE public.commandes
  ADD COLUMN IF NOT EXISTS archivee_admin_at timestamptz,
  ADD COLUMN IF NOT EXISTS archivee_admin_par uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS motif_archivage_admin text;
CREATE INDEX IF NOT EXISTS idx_commandes_archivee_admin_at ON public.commandes (archivee_admin_at) WHERE archivee_admin_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_mes_commandes()
RETURNS SETOF public.commandes LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  RETURN QUERY SELECT c.* FROM public.commandes c
  WHERE c.acheteur_id=auth.uid() AND COALESCE(c.masquee_acheteur,false)=false AND c.archivee_admin_at IS NULL
  ORDER BY c.created_at DESC;
END; $function$;

CREATE OR REPLACE FUNCTION public.rocy_vendeur_mes_commandes()
RETURNS SETOF public.commandes LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  RETURN QUERY SELECT c.* FROM public.commandes c
  WHERE c.vendeur_id=auth.uid() AND c.archivee_admin_at IS NULL
  ORDER BY c.created_at DESC;
END; $function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_commandes_autorisees()
RETURNS SETOF public.commandes LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
  IF NOT public.rocy_a_permission('commandes.lire') THEN RAISE EXCEPTION 'Permission commandes.lire requise.'; END IF;
  RETURN QUERY SELECT c.* FROM public.commandes c WHERE c.archivee_admin_at IS NULL
  ORDER BY COALESCE(c.created_at,c.date_commande) DESC NULLS LAST LIMIT 500;
END; $function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_commandes_archivees()
RETURNS SETOF public.commandes LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $function$
BEGIN
  IF auth.uid() IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Accès réservé à l’administrateur principal.';
  END IF;
  RETURN QUERY SELECT c.* FROM public.commandes c WHERE c.archivee_admin_at IS NOT NULL
  ORDER BY c.archivee_admin_at DESC LIMIT 500;
END; $function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_archiver_commande_abandonnee(p_commande_id uuid,p_admin_id uuid,p_motif text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp' AS $function$
DECLARE v_commande public.commandes%ROWTYPE; v_nb_transactions integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Appel serveur autorisé uniquement.'; END IF;
  IF p_admin_id IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN RAISE EXCEPTION 'Action réservée à l’administrateur principal.'; END IF;
  IF p_commande_id IS NULL OR length(btrim(COALESCE(p_motif,'')))<10 THEN RAISE EXCEPTION 'Commande et motif détaillé obligatoires.'; END IF;
  SELECT c.* INTO v_commande FROM public.commandes c WHERE c.id=p_commande_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable.'; END IF;
  IF v_commande.archivee_admin_at IS NOT NULL THEN RAISE EXCEPTION 'Commande déjà archivée.'; END IF;
  IF lower(COALESCE(v_commande.statut,''))<>'en_attente_paiement' THEN RAISE EXCEPTION 'Seules les commandes en attente de paiement sont archivables.'; END IF;
  IF COALESCE(v_commande.created_at,v_commande.date_commande) IS NULL OR COALESCE(v_commande.created_at,v_commande.date_commande)>now()-interval '30 days' THEN
    RAISE EXCEPTION 'La commande doit avoir au moins 30 jours.';
  END IF;
  IF v_commande.date_envoi IS NOT NULL OR NULLIF(btrim(COALESCE(v_commande.numero_colis,'')),'') IS NOT NULL OR NULLIF(btrim(COALESCE(v_commande.preuve_envoi,'')),'') IS NOT NULL THEN
    RAISE EXCEPTION 'Commande avec informations d’expédition : archivage refusé.';
  END IF;
  SELECT count(*) INTO v_nb_transactions FROM public.transactions t WHERE t.commande_id=p_commande_id;
  IF v_nb_transactions>1 THEN RAISE EXCEPTION 'Plusieurs transactions liées : vérification manuelle requise.'; END IF;
  IF EXISTS(SELECT 1 FROM public.transactions t WHERE t.commande_id=p_commande_id AND
    (lower(COALESCE(t.statut_escrow,''))<>'en_attente_paiement' OR t.date_paiement IS NOT NULL OR
     t.date_expedition IS NOT NULL OR t.date_reception IS NOT NULL OR COALESCE(t.acheteur_a_confirme_recu,false))) THEN
    RAISE EXCEPTION 'Paiement ou étape financière/logistique détecté : archivage refusé.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.transactions t WHERE t.commande_id=p_commande_id
    AND t.fedapay_transaction_id IS NULL
    AND (t.fedapay_checkout_url IS NOT NULL OR t.fedapay_creation_token IS NOT NULL OR t.fedapay_creation_started_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Création FedaPay potentiellement inachevée : vérification manuelle requise.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.rocy_litiges WHERE commande_id=p_commande_id)
   OR EXISTS(SELECT 1 FROM public.rocy_reglements_litiges WHERE commande_id=p_commande_id)
   OR EXISTS(SELECT 1 FROM public.rocy_mouvements_vendeurs WHERE commande_id=p_commande_id)
   OR EXISTS(SELECT 1 FROM public.rocy_journal_financier WHERE commande_id=p_commande_id)
   OR EXISTS(SELECT 1 FROM public.rocy_confirmations_reception WHERE commande_id=p_commande_id)
   OR EXISTS(SELECT 1 FROM public.rocy_suivi_livraisons WHERE commande_id=p_commande_id) THEN
    RAISE EXCEPTION 'Litige, mouvement, journal, suivi ou confirmation lié : archivage refusé.';
  END IF;
  UPDATE public.commandes SET archivee_admin_at=now(),archivee_admin_par=p_admin_id,motif_archivage_admin=btrim(p_motif)
  WHERE id=p_commande_id;
  RETURN jsonb_build_object('success',true,'commande_id',p_commande_id,'message','Commande archivée sans suppression de ses données.');
END; $function$;

REVOKE ALL ON FUNCTION public.rocy_admin_lister_commandes_archivees() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_commandes_archivees() TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_admin_archiver_commande_abandonnee(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_admin_archiver_commande_abandonnee(uuid,uuid,text) TO service_role;
