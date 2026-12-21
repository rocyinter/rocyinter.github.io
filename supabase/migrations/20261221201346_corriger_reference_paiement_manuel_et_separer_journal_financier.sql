-- ROCYINTER : fiabiliser la déclaration des paiements manuels
-- et réserver le journal financier aux opérations ayant un effet financier.
-- Les traces non financières sont enregistrées dans l'historique administratif.

CREATE OR REPLACE FUNCTION public.rocy_admin_declarer_paiement_manuel(
    p_retrait_id uuid, p_moyen text, p_reference text, p_preuve_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'storage', 'pg_temp'
AS $function$
DECLARE
    v_acteur uuid;
    v_retrait public.retraits%ROWTYPE;
    v_mouvement public.rocy_mouvements_vendeurs%ROWTYPE;
    v_reference text;
    v_preuve text;
    v_vendeur_id uuid;
BEGIN
    v_acteur := auth.uid();
    v_reference := NULLIF(trim(p_reference), '');
    v_preuve := NULLIF(trim(p_preuve_path), '');

    IF v_acteur IS NULL OR (
        v_acteur IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid
        AND NOT public.rocy_a_permission('retraits.declarer_paiement_manuel')
    ) THEN
        RAISE EXCEPTION 'Permission de déclaration de paiement manuel requise.';
    END IF;
    IF p_retrait_id IS NULL THEN RAISE EXCEPTION 'Identifiant du retrait manquant.'; END IF;
    IF p_moyen IS NULL OR p_moyen NOT IN ('virement_bancaire','mobile_money','autre') THEN
        RAISE EXCEPTION 'Moyen de paiement manuel invalide.';
    END IF;
    IF v_reference IS NULL OR length(v_reference)>200 THEN
        RAISE EXCEPTION 'Référence de transfert obligatoire.';
    END IF;
    IF v_preuve IS NULL OR length(v_preuve)>1000 THEN
        RAISE EXCEPTION 'Preuve de paiement obligatoire.';
    END IF;

    SELECT * INTO v_retrait FROM public.retraits WHERE id=p_retrait_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Demande de retrait introuvable.'; END IF;
    v_vendeur_id := COALESCE(v_retrait.vendeur_id,v_retrait.user_id);
    IF v_vendeur_id IS NULL THEN RAISE EXCEPTION 'Identifiant du vendeur introuvable.'; END IF;
    IF v_retrait.statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Ce retrait n’est plus en attente.';
    END IF;
    IF v_retrait.paiement_declare_at IS NOT NULL THEN
        RAISE EXCEPTION 'Un paiement a déjà été déclaré pour ce retrait.';
    END IF;
    IF v_retrait.montant IS NULL OR v_retrait.montant<=0 OR v_retrait.montant<>trunc(v_retrait.montant) THEN
        RAISE EXCEPTION 'Montant du retrait invalide.';
    END IF;
    IF v_preuve NOT LIKE v_vendeur_id::text||'/'||p_retrait_id::text||'/%' THEN
        RAISE EXCEPTION 'Chemin de preuve incorrect.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='preuves_retraits' AND name=v_preuve) THEN
        RAISE EXCEPTION 'Fichier de preuve introuvable dans le stockage privé.';
    END IF;

    SELECT * INTO v_mouvement
    FROM public.rocy_mouvements_vendeurs
    WHERE retrait_id=p_retrait_id AND type_mouvement='debit_retrait'
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Réservation financière introuvable.'; END IF;
    IF v_mouvement.vendeur_id IS DISTINCT FROM v_vendeur_id
       OR v_mouvement.montant IS DISTINCT FROM v_retrait.montant::bigint
       OR v_mouvement.statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Réservation financière incohérente.';
    END IF;

    UPDATE public.retraits
    SET moyen_paiement_effectif=p_moyen,
        reference_paiement_manuel=v_reference,
        reference_paiement=v_reference,
        preuve_paiement_path=v_preuve,
        paiement_declare_at=now(),
        paiement_declare_par=v_acteur,
        vendeur_notifie_at=now(),
        confirmation_vendeur_statut='en_attente',
        date_limite_confirmation=now()+interval '72 hours',
        relance_24h_at=NULL,
        relance_48h_at=NULL
    WHERE id=p_retrait_id;

    INSERT INTO public.rocy_journal_financier(acteur_id,retrait_id,action,montant,resultat,details)
    VALUES(v_acteur,p_retrait_id,'paiement_manuel_declare',v_retrait.montant::bigint,
      'en_attente_confirmation_vendeur',
      jsonb_build_object('moyen',p_moyen,'reference',v_reference,'preuve',v_preuve,
        'delai_confirmation_heures',72,'paiement_verifie_prestataire',false));

    PERFORM public.rocy_notification_creer_interne(
      v_vendeur_id,'retrait_paiement_declare','Paiement de votre retrait déclaré',
      'Un paiement manuel a été déclaré pour votre retrait. Vérifiez les informations et confirmez la réception ou ouvrez une contestation. Le délai de réponse est de 72 heures.',
      'retrait',p_retrait_id,
      jsonb_build_object('montant',v_retrait.montant,'moyen',p_moyen,
        'date_limite_confirmation',now()+interval '72 hours'));

    RETURN jsonb_build_object('success',true,'retrait_id',p_retrait_id,
      'statut_retrait','en_attente','confirmation_vendeur','en_attente',
      'delai_heures',72,'notification_creee',true,
      'message','Paiement manuel déclaré. En attente de confirmation du vendeur.');
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_confirmer_reception(
    p_commande_id uuid, p_note text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $function$
DECLARE
    v_acheteur_id uuid;
    v_transaction_id uuid;
    v_statut_escrow text;
    v_date_paiement timestamptz;
    v_dernier_suivi text;
    v_confirmation_id uuid;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
    IF p_commande_id IS NULL THEN RAISE EXCEPTION 'Identifiant de commande manquant.'; END IF;

    SELECT c.acheteur_id,t.id,t.statut_escrow,t.date_paiement
    INTO v_acheteur_id,v_transaction_id,v_statut_escrow,v_date_paiement
    FROM public.commandes c JOIN public.transactions t ON t.commande_id=c.id
    WHERE c.id=p_commande_id FOR UPDATE OF c,t;
    IF NOT FOUND THEN RAISE EXCEPTION 'Commande ou transaction correspondante introuvable.'; END IF;
    IF v_acheteur_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Seul l’acheteur concerné peut confirmer la réception.';
    END IF;
    IF v_statut_escrow IS DISTINCT FROM 'fonds_bloques' OR v_date_paiement IS NULL THEN
        RAISE EXCEPTION 'Le paiement doit être confirmé et les fonds doivent être bloqués.';
    END IF;

    SELECT s.statut_suivi INTO v_dernier_suivi
    FROM public.rocy_suivi_livraisons s
    WHERE s.commande_id=p_commande_id
    ORDER BY s.created_at DESC,s.id DESC LIMIT 1;
    IF v_dernier_suivi IS DISTINCT FROM 'livre_transporteur' THEN
        RAISE EXCEPTION 'La livraison doit d’abord être signalée comme effectuée par le transporteur.';
    END IF;
    IF EXISTS(SELECT 1 FROM public.rocy_litiges l WHERE l.commande_id=p_commande_id AND l.statut IN ('ouvert','en_examen')) THEN
        RAISE EXCEPTION 'Impossible de confirmer : un litige est en cours.';
    END IF;
    IF EXISTS(SELECT 1 FROM public.rocy_confirmations_reception r WHERE r.commande_id=p_commande_id) THEN
        RAISE EXCEPTION 'Cette commande a déjà été confirmée comme reçue.';
    END IF;

    INSERT INTO public.rocy_confirmations_reception(commande_id,acheteur_id,note)
    VALUES(p_commande_id,auth.uid(),NULLIF(trim(p_note),'')) RETURNING id INTO v_confirmation_id;

    INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
    VALUES(auth.uid(),'acheteur_confirme_reception','confirmation_enregistree_sans_liberation_fonds',
      jsonb_build_object('confirmation_id',v_confirmation_id,'commande_id',p_commande_id,
        'transaction_id',v_transaction_id,'dernier_suivi_transporteur',v_dernier_suivi,
        'statut_escrow_inchange',v_statut_escrow,'fonds_liberes',false,
        'note',NULLIF(trim(p_note),'')),'rpc');
    RETURN v_confirmation_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_changer_commande(p_id uuid,p_action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
    v_commande public.commandes%ROWTYPE;
    v_transaction public.transactions%ROWTYPE;
    v_dernier_suivi text;
    v_acteur uuid;
BEGIN
    v_acteur:=auth.uid();
    IF v_acteur IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
        RAISE EXCEPTION 'Accès interdit.';
    END IF;
    IF p_id IS NULL THEN RAISE EXCEPTION 'Identifiant de commande manquant.'; END IF;
    IF p_action IS DISTINCT FROM 'debloquer' THEN
        RAISE EXCEPTION 'Action non prise en charge par cette opération.';
    END IF;

    SELECT * INTO v_commande FROM public.commandes WHERE id=p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable.'; END IF;
    IF v_commande.statut IS DISTINCT FROM 'envoye' THEN
        RAISE EXCEPTION 'Autorisation administrative refusée : la commande doit être expédiée et non déjà traitée.';
    END IF;

    SELECT * INTO v_transaction FROM public.transactions WHERE commande_id=p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transaction financière introuvable.'; END IF;
    IF v_transaction.statut_escrow IS DISTINCT FROM 'fonds_bloques' OR v_transaction.date_paiement IS NULL THEN
        RAISE EXCEPTION 'Autorisation refusée : paiement non confirmé ou fonds non bloqués.';
    END IF;

    SELECT statut_suivi INTO v_dernier_suivi
    FROM public.rocy_suivi_livraisons WHERE commande_id=p_id
    ORDER BY created_at DESC,id DESC LIMIT 1;
    IF v_dernier_suivi IS DISTINCT FROM 'livre_transporteur' THEN
        RAISE EXCEPTION 'Autorisation refusée : livraison transporteur non confirmée.';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM public.rocy_confirmations_reception
      WHERE commande_id=p_id AND acheteur_id=v_commande.acheteur_id) THEN
        RAISE EXCEPTION 'Autorisation refusée : confirmation de réception de l’acheteur absente.';
    END IF;
    IF EXISTS(SELECT 1 FROM public.rocy_litiges
      WHERE commande_id=p_id AND statut IN ('ouvert','en_examen')) THEN
        RAISE EXCEPTION 'Autorisation refusée : un litige est actif sur cette commande.';
    END IF;

    UPDATE public.commandes SET statut='colis_recu' WHERE id=p_id;
    INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
    VALUES(v_acteur,'autorisation_deblocage_administratif','commande_passee_colis_recu_sans_transfert',
      jsonb_build_object('commande_id',p_id,'transaction_id',v_transaction.id,
        'montant_total',v_transaction.montant_total,'statut_commande_avant',v_commande.statut,
        'statut_commande_apres','colis_recu','statut_escrow_avant',v_transaction.statut_escrow,
        'statut_escrow_apres',v_transaction.statut_escrow,'suivi_transporteur',v_dernier_suivi,
        'confirmation_acheteur',true,'fonds_escrow_inchanges',true,
        'transfert_reel_effectue',false),'rpc');
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_vendeur_contester_retrait(p_retrait_id uuid,p_motif text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $function$
DECLARE
    v_acteur uuid;
    v_retrait public.retraits%ROWTYPE;
    v_motif text;
BEGIN
    v_acteur:=auth.uid();
    v_motif:=NULLIF(trim(p_motif),'');
    IF v_acteur IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
    IF p_retrait_id IS NULL THEN RAISE EXCEPTION 'Identifiant du retrait manquant.'; END IF;
    IF v_motif IS NULL OR length(v_motif)<10 OR length(v_motif)>2000 THEN
        RAISE EXCEPTION 'Motif invalide.';
    END IF;

    SELECT * INTO v_retrait FROM public.retraits WHERE id=p_retrait_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Retrait introuvable.'; END IF;
    IF COALESCE(v_retrait.vendeur_id,v_retrait.user_id) IS DISTINCT FROM v_acteur THEN
        RAISE EXCEPTION 'Ce retrait ne vous appartient pas.';
    END IF;
    IF v_retrait.statut IS DISTINCT FROM 'en_attente'
       OR v_retrait.confirmation_vendeur_statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Ce retrait ne peut plus être contesté.';
    END IF;
    IF v_retrait.paiement_declare_at IS NULL THEN RAISE EXCEPTION 'Aucun paiement déclaré.'; END IF;

    UPDATE public.retraits
    SET confirmation_vendeur_statut='conteste',
        confirmation_vendeur_at=now(),
        contestation_vendeur_note=v_motif
    WHERE id=p_retrait_id;

    INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
    VALUES(v_acteur,'vendeur_conteste_retrait','contestation_ouverte',
      jsonb_build_object('retrait_id',p_retrait_id,'montant',v_retrait.montant,
        'motif',v_motif,'moyen',v_retrait.moyen_paiement_effectif,
        'date_declaration_paiement',v_retrait.paiement_declare_at),'rpc');

    RETURN jsonb_build_object('success',true,'retrait_id',p_retrait_id,'confirmation','conteste');
END;
$function$;
