-- Sécurise le suivi logistique et raccorde les deux étapes administratives
-- Le séquestre reste bloqué : aucune opération de transfert n'est effectuée.

CREATE OR REPLACE FUNCTION public.rocy_livraison_ajouter_suivi(
    p_commande_id uuid,
    p_statut_suivi text,
    p_preuve_livraison text DEFAULT NULL,
    p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_id uuid;
    v_preuve text;
    v_statut_commande text;
    v_statut_escrow text;
    v_date_paiement timestamptz;
    v_dernier_suivi text;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Connexion requise.';
    END IF;
    IF NOT public.rocy_a_permission('livraisons.modifier') THEN
        RAISE EXCEPTION 'Permission refusée : suivi des livraisons.';
    END IF;
    IF p_commande_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant de commande manquant.';
    END IF;
    IF p_statut_suivi NOT IN (
        'pris_en_charge','en_transit','tentative_livraison','livre_transporteur','incident'
    ) THEN
        RAISE EXCEPTION 'Étape de livraison non autorisée.';
    END IF;

    SELECT c.statut INTO v_statut_commande
    FROM public.commandes c
    WHERE c.id = p_commande_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commande introuvable.';
    END IF;
    IF v_statut_commande IS DISTINCT FROM 'envoye' THEN
        RAISE EXCEPTION 'Le suivi logistique est autorisé uniquement après la déclaration d’expédition du vendeur.';
    END IF;

    SELECT t.statut_escrow, t.date_paiement
    INTO v_statut_escrow, v_date_paiement
    FROM public.transactions t
    WHERE t.commande_id = p_commande_id
    FOR UPDATE;
    IF NOT FOUND OR v_statut_escrow IS DISTINCT FROM 'fonds_bloques' OR v_date_paiement IS NULL THEN
        RAISE EXCEPTION 'Le paiement doit être confirmé et les fonds bloqués avant le suivi logistique.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.rocy_confirmations_reception r WHERE r.commande_id = p_commande_id) THEN
        RAISE EXCEPTION 'Le suivi ne peut plus être modifié après la confirmation de réception de l’acheteur.';
    END IF;

    SELECT s.statut_suivi INTO v_dernier_suivi
    FROM public.rocy_suivi_livraisons s
    WHERE s.commande_id = p_commande_id
    ORDER BY s.created_at DESC, s.id DESC
    LIMIT 1;

    IF v_dernier_suivi IS NULL THEN
        IF p_statut_suivi IS DISTINCT FROM 'pris_en_charge' THEN
            RAISE EXCEPTION 'La première étape doit être « pris en charge ».';
        END IF;
    ELSIF NOT (
        (v_dernier_suivi = 'pris_en_charge' AND p_statut_suivi IN ('en_transit','incident'))
        OR (v_dernier_suivi = 'en_transit' AND p_statut_suivi IN ('tentative_livraison','livre_transporteur','incident'))
        OR (v_dernier_suivi = 'tentative_livraison' AND p_statut_suivi IN ('en_transit','livre_transporteur','incident'))
        OR (v_dernier_suivi = 'incident' AND p_statut_suivi IN ('en_transit','tentative_livraison'))
    ) THEN
        RAISE EXCEPTION 'Cette étape ne respecte pas l’ordre du suivi logistique.';
    END IF;

    v_preuve := NULLIF(trim(p_preuve_livraison), '');
    IF v_preuve IS NOT NULL AND length(v_preuve) > 2000 THEN
        RAISE EXCEPTION 'La preuve ne peut pas dépasser 2 000 caractères.';
    END IF;
    IF p_statut_suivi = 'livre_transporteur'
       AND (v_preuve IS NULL OR lower(left(v_preuve, 8)) <> 'https://') THEN
        RAISE EXCEPTION 'Une preuve accessible en HTTPS est obligatoire pour confirmer la livraison par le transporteur.';
    END IF;

    INSERT INTO public.rocy_suivi_livraisons (
        commande_id, statut_suivi, preuve_livraison, note, auteur_id
    )
    VALUES (
        p_commande_id, p_statut_suivi, v_preuve, NULLIF(trim(p_note), ''), auth.uid()
    )
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_changer_commande(p_id uuid, p_action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_commande public.commandes%ROWTYPE;
    v_transaction public.transactions%ROWTYPE;
    v_dernier_suivi text;
    v_acteur uuid;
BEGIN
    v_acteur := auth.uid();
    IF v_acteur IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
        RAISE EXCEPTION 'Accès interdit.';
    END IF;
    IF p_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant de commande manquant.';
    END IF;
    IF p_action IS DISTINCT FROM 'debloquer' THEN
        RAISE EXCEPTION 'Action non prise en charge par cette opération.';
    END IF;

    SELECT * INTO v_commande
    FROM public.commandes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commande introuvable.';
    END IF;
    IF v_commande.statut IS DISTINCT FROM 'envoye' THEN
        RAISE EXCEPTION 'Autorisation administrative refusée : la commande doit être expédiée et non déjà traitée.';
    END IF;

    SELECT * INTO v_transaction
    FROM public.transactions WHERE commande_id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaction financière introuvable.';
    END IF;
    IF v_transaction.statut_escrow IS DISTINCT FROM 'fonds_bloques'
       OR v_transaction.date_paiement IS NULL THEN
        RAISE EXCEPTION 'Autorisation refusée : paiement non confirmé ou fonds non bloqués.';
    END IF;

    SELECT statut_suivi INTO v_dernier_suivi
    FROM public.rocy_suivi_livraisons
    WHERE commande_id = p_id
    ORDER BY created_at DESC, id DESC
    LIMIT 1;
    IF v_dernier_suivi IS DISTINCT FROM 'livre_transporteur' THEN
        RAISE EXCEPTION 'Autorisation refusée : livraison transporteur non confirmée.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.rocy_confirmations_reception
        WHERE commande_id = p_id AND acheteur_id = v_commande.acheteur_id
    ) THEN
        RAISE EXCEPTION 'Autorisation refusée : confirmation de réception de l’acheteur absente.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.rocy_litiges
        WHERE commande_id = p_id AND statut IN ('ouvert','en_examen')
    ) THEN
        RAISE EXCEPTION 'Autorisation refusée : un litige est actif sur cette commande.';
    END IF;

    UPDATE public.commandes SET statut = 'colis_recu' WHERE id = p_id;
    INSERT INTO public.rocy_journal_financier (
        acteur_id, commande_id, transaction_id, action, montant,
        statut_commande_avant, statut_commande_apres,
        statut_escrow_avant, statut_escrow_apres, resultat, details
    )
    VALUES (
        v_acteur, p_id, v_transaction.id, 'autorisation_deblocage_administratif',
        v_transaction.montant_total, v_commande.statut, 'colis_recu',
        v_transaction.statut_escrow, v_transaction.statut_escrow, 'autorise',
        jsonb_build_object(
            'suivi_transporteur',v_dernier_suivi,
            'confirmation_acheteur',true,
            'fonds_escrow_inchanges',true,
            'transfert_reel_effectue',false
        )
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_confirmer_credit_vendeur(p_commande_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_acheteur_id uuid;
    v_vendeur_id uuid;
    v_statut_commande text;
    v_transaction public.transactions%ROWTYPE;
    v_confirmation public.rocy_confirmations_reception%ROWTYPE;
    v_mouvement public.rocy_mouvements_vendeurs%ROWTYPE;
    v_dernier_suivi text;
BEGIN
    IF auth.uid() IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
        RAISE EXCEPTION 'Réservé à l’administrateur principal';
    END IF;
    IF p_commande_id IS NULL THEN
        RAISE EXCEPTION 'Commande obligatoire';
    END IF;

    SELECT acheteur_id, vendeur_id, statut
    INTO v_acheteur_id, v_vendeur_id, v_statut_commande
    FROM public.commandes WHERE id = p_commande_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commande introuvable';
    END IF;
    IF v_statut_commande IS DISTINCT FROM 'colis_recu' THEN
        RAISE EXCEPTION 'Le crédit vendeur ne peut être rendu disponible qu’après l’autorisation administrative de réception.';
    END IF;

    SELECT * INTO v_transaction
    FROM public.transactions WHERE commande_id = p_commande_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaction introuvable';
    END IF;
    IF v_transaction.acheteur_id IS DISTINCT FROM v_acheteur_id
       OR v_transaction.vendeur_id IS DISTINCT FROM v_vendeur_id THEN
        RAISE EXCEPTION 'Incohérence acheteur/vendeur';
    END IF;
    IF v_transaction.statut_escrow IS DISTINCT FROM 'fonds_bloques'
       OR v_transaction.date_paiement IS NULL THEN
        RAISE EXCEPTION 'Les fonds ne sont pas correctement bloqués';
    END IF;
    IF v_transaction.vendeur_recoit IS NULL OR v_transaction.vendeur_recoit <= 0 THEN
        RAISE EXCEPTION 'Montant vendeur nul, négatif ou absent';
    END IF;

    SELECT statut_suivi INTO v_dernier_suivi
    FROM public.rocy_suivi_livraisons
    WHERE commande_id = p_commande_id
    ORDER BY created_at DESC, id DESC
    LIMIT 1;
    IF v_dernier_suivi IS DISTINCT FROM 'livre_transporteur' THEN
        RAISE EXCEPTION 'La livraison du transporteur n’est pas confirmée';
    END IF;

    SELECT * INTO v_confirmation
    FROM public.rocy_confirmations_reception
    WHERE commande_id = p_commande_id AND acheteur_id = v_acheteur_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Réception non confirmée par l’acheteur';
    END IF;
    IF v_confirmation.created_at IS NULL
       OR v_confirmation.created_at > now() - interval '48 hours' THEN
        RAISE EXCEPTION 'Le délai de sécurité de 48 heures n’est pas écoulé';
    END IF;

    SELECT * INTO v_mouvement
    FROM public.rocy_mouvements_vendeurs
    WHERE transaction_id = v_transaction.id
      AND commande_id = p_commande_id
      AND type_mouvement = 'credit_vente'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Crédit vendeur introuvable';
    END IF;
    IF v_mouvement.vendeur_id IS DISTINCT FROM v_vendeur_id
       OR v_mouvement.montant IS DISTINCT FROM v_transaction.vendeur_recoit
       OR v_mouvement.montant <= 0 THEN
        RAISE EXCEPTION 'Montant ou bénéficiaire du crédit incohérent';
    END IF;
    IF v_mouvement.statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Ce crédit a déjà été confirmé ou annulé';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.rocy_litiges
        WHERE commande_id = p_commande_id AND statut IN ('ouvert','en_examen')
    ) THEN
        RAISE EXCEPTION 'Un litige actif bloque le crédit vendeur';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.rocy_litiges
        WHERE commande_id = p_commande_id AND decision IS DISTINCT FROM 'vendeur_favorise'
    ) THEN
        RAISE EXCEPTION 'Une décision de litige ne permet pas la mise à disposition du crédit';
    END IF;

    UPDATE public.rocy_mouvements_vendeurs
    SET statut = 'confirme',
        confirme_at = now(),
        details = COALESCE(details, '{}'::jsonb) || jsonb_build_object(
            'disponible_au_retrait',true,
            'date_confirmation_credit',now(),
            'confirme_par',auth.uid(),
            'fonds_escrow_toujours_bloques',true,
            'transfert_reel_effectue',false
        )
    WHERE id = v_mouvement.id;

    INSERT INTO public.rocy_journal_financier (
        acteur_id, commande_id, transaction_id, action, montant,
        statut_escrow_avant, statut_escrow_apres, resultat, details
    )
    VALUES (
        auth.uid(), p_commande_id, v_transaction.id,
        'credit_vendeur_rendu_disponible', v_mouvement.montant,
        v_transaction.statut_escrow, v_transaction.statut_escrow,
        'credit_disponible_sans_transfert',
        jsonb_build_object(
            'mouvement_id',v_mouvement.id,
            'confirmation_reception_id',v_confirmation.id,
            'dernier_suivi_livraison',v_dernier_suivi,
            'fonds_escrow_toujours_bloques',true,
            'transfert_reel_effectue',false
        )
    );

    RETURN jsonb_build_object(
        'success',true,
        'message','Crédit vendeur disponible, fonds toujours bloqués',
        'montant',v_mouvement.montant,
        'transfert_reel_effectue',false
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_livraison_ajouter_suivi(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_livraison_ajouter_suivi(uuid,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_admin_changer_commande(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_changer_commande(uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_confirmer_credit_vendeur(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_confirmer_credit_vendeur(uuid) TO authenticated;
