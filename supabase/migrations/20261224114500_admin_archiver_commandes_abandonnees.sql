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
  -- Même ordre de verrouillage que les RPC de paiement : transaction puis commande.
  PERFORM 1 FROM public.transactions t WHERE t.commande_id=p_commande_id FOR UPDATE;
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


-- Empêcher toute création ou confirmation de paiement après archivage.
CREATE OR REPLACE FUNCTION public.rocy_reserver_creation_fedapay(p_transaction_id uuid,p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE v_transaction public.transactions%ROWTYPE; v_commande public.commandes%ROWTYPE;
BEGIN
  IF p_transaction_id IS NULL OR p_token IS NULL THEN
    RETURN jsonb_build_object('success',false,'message','Paramètres invalides.');
  END IF;
  SELECT * INTO v_transaction FROM public.transactions WHERE id=p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'message','Transaction introuvable.'); END IF;
  IF v_transaction.commande_id IS NOT NULL THEN
    SELECT * INTO v_commande FROM public.commandes WHERE id=v_transaction.commande_id FOR UPDATE;
    IF NOT FOUND OR v_commande.archivee_admin_at IS NOT NULL THEN
      RETURN jsonb_build_object('success',false,'message','Commande archivée ou introuvable : paiement interdit.');
    END IF;
  END IF;
  IF v_transaction.fedapay_transaction_id IS NOT NULL THEN
    RETURN jsonb_build_object('success',true,'status','existant','fedapay_id',v_transaction.fedapay_transaction_id,'checkout_url',v_transaction.fedapay_checkout_url);
  END IF;
  IF v_transaction.statut_escrow IS DISTINCT FROM 'en_attente_paiement' THEN
    RETURN jsonb_build_object('success',false,'message','Transaction non payable.');
  END IF;
  IF v_transaction.fedapay_creation_token IS NOT NULL THEN
    RETURN jsonb_build_object('success',false,'status','occupe','message','Une création de paiement est déjà réservée. Vérification nécessaire.');
  END IF;
  UPDATE public.transactions SET fedapay_creation_token=p_token,fedapay_creation_started_at=now() WHERE id=p_transaction_id;
  RETURN jsonb_build_object('success',true,'status','reserve','token',p_token);
END; $function$;

CREATE OR REPLACE FUNCTION public.rocy_finaliser_conversion_commande(
  p_commande_id uuid,p_montant_articles_xof bigint,p_frais_livraison_xof bigint,
  p_taux_articles_vers_xof numeric,p_taux_livraison_vers_xof numeric,p_taux_change_maj timestamptz
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp' AS $function$
DECLARE v_c public.commandes%ROWTYPE; v_t public.transactions%ROWTYPE; v_commission bigint; v_taux numeric; v_total bigint;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'Accès serveur uniquement.'; END IF;
  IF p_montant_articles_xof IS NULL OR p_montant_articles_xof<=0 OR p_frais_livraison_xof IS NULL OR p_frais_livraison_xof<0
    OR p_taux_articles_vers_xof IS NULL OR p_taux_articles_vers_xof<=0 OR p_taux_livraison_vers_xof IS NULL OR p_taux_livraison_vers_xof<=0
    OR p_taux_change_maj IS NULL OR p_taux_change_maj>now()+interval '5 minutes' OR p_taux_change_maj<now()-interval '36 hours' THEN
    RAISE EXCEPTION 'Conversion de devise invalide ou taux trop ancien.';
  END IF;
  -- Verrouiller transaction puis commande, comme les autres opérations de paiement.
  SELECT * INTO v_t FROM public.transactions WHERE commande_id=p_commande_id FOR UPDATE;
  IF NOT FOUND OR v_t.statut_escrow<>'en_attente_paiement' THEN RAISE EXCEPTION 'Transaction non payable.'; END IF;
  SELECT * INTO v_c FROM public.commandes WHERE id=p_commande_id FOR UPDATE;
  IF NOT FOUND OR v_c.statut<>'en_attente_paiement' OR v_c.archivee_admin_at IS NOT NULL THEN RAISE EXCEPTION 'Commande non payable ou archivée.'; END IF;
  v_taux:=CASE WHEN p_montant_articles_xof<=500000 THEN 8.5 WHEN p_montant_articles_xof<=2000000 THEN 7.5 ELSE 6.5 END;
  v_commission:=round(p_montant_articles_xof*v_taux/100);
  v_total:=p_montant_articles_xof+p_frais_livraison_xof;
  UPDATE public.commandes SET total=v_total,montant_total=v_total,montant_articles=p_montant_articles_xof,commission=v_commission,
    frais_livraison_total=p_frais_livraison_xof,frais_vendeur=p_frais_livraison_xof,montant_articles_xof=p_montant_articles_xof,
    frais_livraison_xof=p_frais_livraison_xof,taux_articles_vers_xof=p_taux_articles_vers_xof,
    taux_livraison_vers_xof=p_taux_livraison_vers_xof,taux_change_maj=p_taux_change_maj WHERE id=p_commande_id;
  UPDATE public.transactions SET montant_total=v_total,montant_articles=p_montant_articles_xof,commission_taux=v_taux,
    commission_montant=v_commission,vendeur_recoit=p_montant_articles_xof-v_commission+p_frais_livraison_xof,
    montant_articles_xof=p_montant_articles_xof,frais_livraison_xof=p_frais_livraison_xof,
    taux_articles_vers_xof=p_taux_articles_vers_xof,taux_livraison_vers_xof=p_taux_livraison_vers_xof,
    taux_change_maj=p_taux_change_maj WHERE id=v_t.id;
  RETURN jsonb_build_object('success',true,'montant_articles_xof',p_montant_articles_xof,'frais_livraison_xof',p_frais_livraison_xof,
    'total_xof',v_total,'commission_xof',v_commission,'vendeur_recoit_xof',p_montant_articles_xof-v_commission+p_frais_livraison_xof);
END; $function$;

CREATE OR REPLACE FUNCTION public.rocy_confirmer_paiement_fedapay(p_transaction_id uuid,p_fedapay_id text,p_montant bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE v_transaction public.transactions%ROWTYPE; v_commande public.commandes%ROWTYPE;
BEGIN
  SELECT * INTO v_transaction FROM public.transactions WHERE id=p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction ROCYINTER introuvable'; END IF;
  IF v_transaction.fedapay_transaction_id IS DISTINCT FROM p_fedapay_id THEN RAISE EXCEPTION 'Identifiant FedaPay incorrect'; END IF;
  IF v_transaction.montant_total IS DISTINCT FROM p_montant THEN RAISE EXCEPTION 'Montant du paiement incorrect'; END IF;
  IF v_transaction.commande_id IS NULL THEN RAISE EXCEPTION 'Commande associée introuvable'; END IF;
  SELECT * INTO v_commande FROM public.commandes WHERE id=v_transaction.commande_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF v_commande.archivee_admin_at IS NOT NULL THEN RAISE EXCEPTION 'Commande archivée : confirmation de paiement refusée'; END IF;
  IF v_transaction.statut_escrow='fonds_bloques' AND v_commande.statut='paiement_confirme' THEN
    RETURN jsonb_build_object('success',true,'message','Paiement déjà confirmé','idempotent',true);
  END IF;
  IF v_transaction.statut_escrow<>'en_attente_paiement' OR v_commande.statut<>'en_attente_paiement' THEN
    RAISE EXCEPTION 'Statuts incompatibles pour confirmer le paiement';
  END IF;
  IF v_transaction.vendeur_id IS NULL OR v_transaction.vendeur_recoit IS NULL OR v_transaction.vendeur_recoit<=0 THEN
    RAISE EXCEPTION 'Informations financières du vendeur invalides';
  END IF;
  UPDATE public.transactions SET statut_escrow='fonds_bloques',date_paiement=COALESCE(date_paiement,now()) WHERE id=p_transaction_id;
  UPDATE public.commandes SET statut='paiement_confirme' WHERE id=v_transaction.commande_id;
  INSERT INTO public.rocy_journal_financier(acteur_id,commande_id,transaction_id,action,montant,statut_commande_avant,statut_commande_apres,
    statut_escrow_avant,statut_escrow_apres,resultat,details)
  VALUES(NULL,v_transaction.commande_id,p_transaction_id,'paiement_fedapay_confirme',v_transaction.montant_total,v_commande.statut,
    'paiement_confirme',v_transaction.statut_escrow,'fonds_bloques','confirme',
    jsonb_build_object('acteur','systeme','prestataire','FedaPay','fedapay_transaction_id',p_fedapay_id,'transfert_reel_effectue',false,'fonds_bloques',true));
  INSERT INTO public.rocy_mouvements_vendeurs(vendeur_id,commande_id,transaction_id,type_mouvement,montant,statut,details)
  VALUES(v_transaction.vendeur_id,v_transaction.commande_id,p_transaction_id,'credit_vente',v_transaction.vendeur_recoit,'en_attente',
    jsonb_build_object('origine','paiement_fedapay_confirme','fedapay_transaction_id',p_fedapay_id,'fonds_bloques',true,
      'disponible_au_retrait',false,'transfert_reel_effectue',false))
  ON CONFLICT(transaction_id) WHERE type_mouvement='credit_vente' AND transaction_id IS NOT NULL DO NOTHING;
  RETURN jsonb_build_object('success',true,'message','Paiement confirmé, fonds bloqués et mouvement vendeur enregistré en attente','idempotent',false);
END; $function$;

REVOKE ALL ON FUNCTION public.rocy_admin_lister_commandes_archivees() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_commandes_archivees() TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_admin_archiver_commande_abandonnee(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_admin_archiver_commande_abandonnee(uuid,uuid,text) TO service_role;
