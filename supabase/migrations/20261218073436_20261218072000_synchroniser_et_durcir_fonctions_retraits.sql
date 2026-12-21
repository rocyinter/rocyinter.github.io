CREATE OR REPLACE FUNCTION public.rocy_admin_changer_retrait(p_id uuid, p_statut text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_retrait public.retraits%ROWTYPE;
    v_mouvement public.rocy_mouvements_vendeurs%ROWTYPE;
    v_acteur uuid;
BEGIN
    v_acteur := auth.uid();

    IF v_acteur IS DISTINCT FROM
       '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
        RAISE EXCEPTION 'Accès interdit.';
    END IF;

    IF p_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant du retrait manquant.';
    END IF;

    IF p_statut IS DISTINCT FROM 'refuse'
       AND p_statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Statut non autorisé.';
    END IF;

    SELECT *
    INTO v_retrait
    FROM public.retraits
    WHERE id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Demande de retrait introuvable.';
    END IF;

    IF v_retrait.statut = 'paye' THEN
        RAISE EXCEPTION
            'Un retrait déjà payé ne peut pas être modifié.';
    END IF;

    IF p_statut = 'en_attente' THEN
        IF v_retrait.statut = 'en_attente' THEN
            RETURN;
        END IF;

        RAISE EXCEPTION
            'Un retrait refusé ne peut pas être réactivé. Le vendeur doit effectuer une nouvelle demande.';
    END IF;

    IF v_retrait.statut = 'refuse' THEN
        RAISE EXCEPTION 'Ce retrait est déjà refusé.';
    END IF;

    SELECT *
    INTO v_mouvement
    FROM public.rocy_mouvements_vendeurs
    WHERE retrait_id = p_id
      AND type_mouvement = 'debit_retrait'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Réservation financière introuvable. Refus impossible.';
    END IF;

    IF v_mouvement.vendeur_id IS DISTINCT FROM v_retrait.vendeur_id
       OR v_mouvement.montant IS DISTINCT FROM v_retrait.montant::bigint THEN
        RAISE EXCEPTION
            'Incohérence entre le retrait et sa réservation financière.';
    END IF;

    IF v_mouvement.statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION
            'La réservation n''est plus en attente.';
    END IF;

    UPDATE public.rocy_mouvements_vendeurs
    SET statut = 'annule',
        details = COALESCE(details, '{}'::jsonb)
            || jsonb_build_object(
                'reservation_active', false,
                'reservation_liberee', true,
                'date_liberation', now(),
                'liberee_par', v_acteur,
                'motif', 'retrait_refuse'
            )
    WHERE id = v_mouvement.id;

    UPDATE public.retraits
    SET statut = 'refuse'
    WHERE id = p_id;

    INSERT INTO public.rocy_journal_financier (
        acteur_id,
        retrait_id,
        action,
        montant,
        resultat,
        details
    )
    VALUES (
        v_acteur,
        p_id,
        'retrait_refuse_reservation_liberee',
        v_retrait.montant::bigint,
        'reservation_annulee',
        jsonb_build_object(
            'statut_avant', v_retrait.statut,
            'statut_apres', 'refuse',
            'mouvement_id', v_mouvement.id,
            'reservation_liberee', true,
            'paiement_effectue', false
        )
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rocy_admin_cloturer_retrait_sans_confirmation(p_retrait_id uuid, p_motif text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'storage', 'pg_temp'
AS $function$
DECLARE
    v_retrait public.retraits%ROWTYPE;
    v_mouvement public.rocy_mouvements_vendeurs%ROWTYPE;
    v_vendeur_id uuid;
    v_admin_id uuid;
    v_reference text;
BEGIN
    v_admin_id := auth.uid();

    IF v_admin_id IS DISTINCT FROM
       '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
        RAISE EXCEPTION 'Action réservée à l’administrateur principal';
    END IF;

    IF p_retrait_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant du retrait obligatoire';
    END IF;

    IF p_motif IS NULL
       OR length(trim(p_motif)) < 20
       OR length(trim(p_motif)) > 2000 THEN
        RAISE EXCEPTION 'Le motif doit contenir entre 20 et 2000 caractères';
    END IF;

    SELECT *
    INTO v_retrait
    FROM public.retraits
    WHERE id = p_retrait_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Retrait introuvable';
    END IF;

    v_vendeur_id := COALESCE(v_retrait.vendeur_id, v_retrait.user_id);
    v_reference := NULLIF(trim(v_retrait.reference_paiement_manuel), '');

    IF v_vendeur_id IS NULL THEN
        RAISE EXCEPTION 'Vendeur du retrait introuvable';
    END IF;

    IF v_retrait.statut IS DISTINCT FROM 'en_attente'
       OR v_retrait.confirmation_vendeur_statut
          IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Ce retrait ne peut pas être clôturé dans son état actuel';
    END IF;

    IF v_retrait.paiement_declare_at IS NULL
       OR v_retrait.paiement_declare_par IS NULL
       OR v_retrait.date_limite_confirmation IS NULL
       OR now() < v_retrait.date_limite_confirmation THEN
        RAISE EXCEPTION 'Le délai de 72 heures doit être écoulé et la déclaration complète';
    END IF;

    IF COALESCE(v_retrait.moyen_paiement_effectif, '') NOT IN
       ('virement_bancaire', 'mobile_money', 'autre')
       OR v_reference IS NULL
       OR v_retrait.preuve_paiement_path IS NULL
       OR trim(v_retrait.preuve_paiement_path) = '' THEN
        RAISE EXCEPTION 'Les informations du paiement manuel sont incomplètes';
    END IF;

    IF v_retrait.montant IS NULL OR v_retrait.montant <= 0 THEN
        RAISE EXCEPTION 'Montant du retrait invalide';
    END IF;

    IF left(
        v_retrait.preuve_paiement_path,
        length(v_vendeur_id::text || '/' || p_retrait_id::text || '/')
    ) <> v_vendeur_id::text || '/' || p_retrait_id::text || '/' THEN
        RAISE EXCEPTION 'La preuve ne correspond pas au vendeur et au retrait';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM storage.objects
        WHERE bucket_id = 'preuves_retraits'
          AND name = v_retrait.preuve_paiement_path
    ) THEN
        RAISE EXCEPTION 'La preuve du paiement est introuvable';
    END IF;

    SELECT *
    INTO v_mouvement
    FROM public.rocy_mouvements_vendeurs
    WHERE retrait_id = p_retrait_id
      AND type_mouvement = 'debit_retrait'
    FOR UPDATE;

    IF NOT FOUND
       OR v_mouvement.vendeur_id IS DISTINCT FROM v_vendeur_id
       OR v_mouvement.montant IS DISTINCT FROM v_retrait.montant::bigint
       OR v_mouvement.statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Mouvement financier absent ou incohérent';
    END IF;

    UPDATE public.rocy_mouvements_vendeurs
    SET statut = 'confirme',
        reference_externe = v_reference,
        confirme_at = now(),
        details = COALESCE(details, '{}'::jsonb)
          || jsonb_build_object(
              'retrait_paye', true,
              'reservation_active', false,
              'cloture_admin_apres_absence_confirmation', true,
              'reception_confirmee_par_vendeur', false,
              'admin_cloture_id', v_admin_id,
              'admin_cloture_at', now(),
              'motif_cloture', trim(p_motif)
          )
    WHERE id = v_mouvement.id;

    UPDATE public.retraits
    SET statut = 'paye',
        confirmation_vendeur_statut = 'cloture_admin',
        cloture_admin_at = now(),
        cloture_admin_id = v_admin_id,
        cloture_admin_motif = trim(p_motif),
        reference_paiement = v_reference,
        date_paiement = paiement_declare_at,
        admin_paiement_id = paiement_declare_par
    WHERE id = p_retrait_id;

    INSERT INTO public.rocy_journal_financier (
        acteur_id,
        action,
        montant,
        resultat,
        details,
        retrait_id
    )
    VALUES (
        v_admin_id,
        'retrait_cloture_admin_absence_confirmation',
        v_retrait.montant::bigint,
        'cloture_administrative_apres_verification',
        jsonb_build_object(
            'vendeur_id', v_vendeur_id,
            'moyen_paiement', v_retrait.moyen_paiement_effectif,
            'reference', v_reference,
            'preuve', v_retrait.preuve_paiement_path,
            'confirmation_vendeur', false,
            'administrateur_declarant', v_retrait.paiement_declare_par,
            'date_declaration_paiement', v_retrait.paiement_declare_at,
            'motif', trim(p_motif)
        ),
        p_retrait_id
    );

    RETURN jsonb_build_object(
        'success', true,
        'retrait_id', p_retrait_id,
        'statut', 'paye',
        'confirmation_vendeur', false,
        'cloture_admin', true
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rocy_admin_confirmer_retrait_paye(p_id uuid, p_reference text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_retrait public.retraits%ROWTYPE;
  v_mouvement public.rocy_mouvements_vendeurs%ROWTYPE;
  v_acteur uuid;
  v_reference text;
BEGIN
  v_acteur := auth.uid();
  v_reference := NULLIF(trim(p_reference), '');

  IF v_acteur IS DISTINCT FROM
    '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Accès interdit.';
  END IF;

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'Identifiant du retrait manquant.';
  END IF;

  IF v_reference IS NULL OR length(v_reference) > 200 THEN
    RAISE EXCEPTION 'Référence de paiement invalide.';
  END IF;

  SELECT *
  INTO v_retrait
  FROM public.retraits
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Retrait introuvable.';
  END IF;

  IF v_retrait.statut IS DISTINCT FROM 'en_attente' THEN
    RAISE EXCEPTION 'Ce retrait n’est plus en attente.';
  END IF;

  IF v_retrait.paiement_verifie_prestataire IS DISTINCT FROM true
     OR v_retrait.date_verification_prestataire IS NULL
     OR NULLIF(trim(v_retrait.reference_prestataire), '') IS NULL THEN
    RAISE EXCEPTION
      'Paiement non confirmé par le prestataire.';
  END IF;

  IF v_reference IS DISTINCT FROM
     trim(v_retrait.reference_prestataire) THEN
    RAISE EXCEPTION
      'La référence ne correspond pas à celle du prestataire.';
  END IF;

  IF v_retrait.montant IS NULL OR v_retrait.montant <= 0 THEN
    RAISE EXCEPTION 'Montant du retrait invalide.';
  END IF;

  SELECT *
  INTO v_mouvement
  FROM public.rocy_mouvements_vendeurs
  WHERE retrait_id = p_id
    AND type_mouvement = 'debit_retrait'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Réservation financière du retrait introuvable.';
  END IF;

  IF v_mouvement.vendeur_id IS DISTINCT FROM
     COALESCE(v_retrait.vendeur_id, v_retrait.user_id)
     OR v_mouvement.montant IS DISTINCT FROM
        v_retrait.montant::bigint
     OR v_mouvement.statut IS DISTINCT FROM 'en_attente' THEN
    RAISE EXCEPTION
      'La réservation financière ne correspond pas au retrait.';
  END IF;

  UPDATE public.rocy_mouvements_vendeurs
  SET statut = 'confirme',
      reference_externe = v_reference,
      confirme_at = now(),
      details = COALESCE(details, '{}'::jsonb)
        || jsonb_build_object(
          'paiement_verifie_prestataire', true,
          'retrait_paye', true,
          'reservation_active', false,
          'reference_prestataire', v_reference
        )
  WHERE id = v_mouvement.id;

  UPDATE public.retraits
  SET statut = 'paye',
      reference_paiement = v_reference,
      date_paiement = now(),
      admin_paiement_id = v_acteur
  WHERE id = p_id;

  INSERT INTO public.rocy_journal_financier (
    action,
    acteur_id,
    retrait_id,
    resultat,
    details
  )
  VALUES (
    'confirmation_retrait_paye',
    v_acteur,
    p_id,
    'paiement_confirme_par_prestataire',
    jsonb_build_object(
      'reference', v_reference,
      'montant', v_retrait.montant,
      'verification_externe', true
    )
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rocy_admin_declarer_paiement_manuel(p_retrait_id uuid, p_moyen text, p_reference text, p_preuve_path text)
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

    IF v_acteur IS NULL
       OR (
         v_acteur IS DISTINCT FROM
           '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid
         AND NOT public.rocy_a_permission(
           'retraits.declarer_paiement_manuel'
         )
       ) THEN
        RAISE EXCEPTION 'Permission de déclaration de paiement manuel requise.';
    END IF;

    IF p_retrait_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant du retrait manquant.';
    END IF;

    IF p_moyen IS NULL OR p_moyen NOT IN (
        'virement_bancaire', 'mobile_money', 'autre'
    ) THEN
        RAISE EXCEPTION 'Moyen de paiement manuel invalide.';
    END IF;

    IF v_reference IS NULL OR length(v_reference) > 200 THEN
        RAISE EXCEPTION 'Référence de transfert obligatoire.';
    END IF;

    IF v_preuve IS NULL OR length(v_preuve) > 1000 THEN
        RAISE EXCEPTION 'Preuve de paiement obligatoire.';
    END IF;

    SELECT *
    INTO v_retrait
    FROM public.retraits
    WHERE id = p_retrait_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Retrait introuvable.';
    END IF;

    v_vendeur_id := COALESCE(
        v_retrait.vendeur_id,
        v_retrait.user_id
    );

    IF v_vendeur_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant du vendeur introuvable.';
    END IF;

    IF v_retrait.statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Ce retrait n’est plus en attente.';
    END IF;

    IF v_retrait.paiement_declare_at IS NOT NULL THEN
        RAISE EXCEPTION 'Un paiement a déjà été déclaré pour ce retrait.';
    END IF;

    IF v_retrait.montant IS NULL
       OR v_retrait.montant <= 0
       OR v_retrait.montant <> trunc(v_retrait.montant) THEN
        RAISE EXCEPTION 'Montant du retrait invalide.';
    END IF;

    IF v_preuve NOT LIKE
       v_vendeur_id::text || '/' || p_retrait_id::text || '/%' THEN
        RAISE EXCEPTION 'Chemin de preuve incorrect.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM storage.objects
        WHERE bucket_id = 'preuves_retraits'
          AND name = v_preuve
    ) THEN
        RAISE EXCEPTION 'Fichier de preuve introuvable dans le stockage privé.';
    END IF;

    SELECT *
    INTO v_mouvement
    FROM public.rocy_mouvements_vendeurs
    WHERE retrait_id = p_retrait_id
      AND type_mouvement = 'debit_retrait'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Réservation financière introuvable.';
    END IF;

    IF v_mouvement.vendeur_id IS DISTINCT FROM v_vendeur_id
       OR v_mouvement.montant IS DISTINCT FROM v_retrait.montant::bigint
       OR v_mouvement.statut IS DISTINCT FROM 'en_attente' THEN
        RAISE EXCEPTION 'Réservation financière incohérente.';
    END IF;

    UPDATE public.retraits
    SET moyen_paiement_effectif = p_moyen,
        reference_paiement_manuel = v_reference,
        preuve_paiement_path = v_preuve,
        paiement_declare_at = now(),
        paiement_declare_par = v_acteur,
        vendeur_notifie_at = now(),
        confirmation_vendeur_statut = 'en_attente',
        date_limite_confirmation = now() + interval '72 hours',
        relance_24h_at = NULL,
        relance_48h_at = NULL
    WHERE id = p_retrait_id;

    INSERT INTO public.rocy_journal_financier (
        acteur_id,
        retrait_id,
        action,
        montant,
        resultat,
        details
    )
    VALUES (
        v_acteur,
        p_retrait_id,
        'paiement_manuel_declare',
        v_retrait.montant::bigint,
        'en_attente_confirmation_vendeur',
        jsonb_build_object(
            'moyen', p_moyen,
            'reference', v_reference,
            'preuve', v_preuve,
            'delai_confirmation_heures', 72,
            'paiement_verifie_prestataire', false
        )
    );

    PERFORM public.rocy_notification_creer_interne(
        v_vendeur_id,
        'retrait_paiement_declare',
        'Paiement de votre retrait déclaré',
        'Un paiement manuel a été déclaré pour votre retrait. Vérifiez les informations et confirmez la réception ou ouvrez une contestation. Le délai de réponse est de 72 heures.',
        'retrait',
        p_retrait_id,
        jsonb_build_object(
            'montant', v_retrait.montant,
            'moyen', p_moyen,
            'date_limite_confirmation', now() + interval '72 hours'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'retrait_id', p_retrait_id,
        'statut_retrait', 'en_attente',
        'confirmation_vendeur', 'en_attente',
        'delai_heures', 72,
        'notification_creee', true,
        'message', 'Paiement manuel déclaré. En attente de confirmation du vendeur.'
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rocy_admin_resoudre_contestation_retrait(p_retrait_id uuid, p_decision text, p_motif text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_retrait public.retraits%ROWTYPE;
    v_mouvement public.rocy_mouvements_vendeurs%ROWTYPE;
    v_vendeur_id uuid;
    v_reference text;
    v_preuve_existe boolean := false;
    v_date_decision timestamptz := now();
BEGIN
    IF v_admin_id IS DISTINCT FROM
       '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
        RAISE EXCEPTION 'Action réservée à l administration principale';
    END IF;

    IF p_retrait_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant du retrait obligatoire';
    END IF;

    IF p_decision IS NULL
       OR p_decision NOT IN (
           'paiement_confirme',
           'paiement_non_effectue'
       ) THEN
        RAISE EXCEPTION 'Décision invalide';
    END IF;

    IF p_motif IS NULL
       OR length(trim(p_motif)) < 20
       OR length(trim(p_motif)) > 2000 THEN
        RAISE EXCEPTION 'Le motif doit contenir entre 20 et 2000 caractères';
    END IF;

    SELECT *
    INTO v_retrait
    FROM public.retraits
    WHERE id = p_retrait_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Retrait introuvable';
    END IF;

    IF v_retrait.statut <> 'en_attente'
       OR v_retrait.confirmation_vendeur_statut <> 'conteste' THEN
        RAISE EXCEPTION 'Ce retrait ne possède pas une contestation en attente de décision';
    END IF;

    v_vendeur_id := COALESCE(
        v_retrait.vendeur_id,
        v_retrait.user_id
    );

    IF v_vendeur_id IS NULL THEN
        RAISE EXCEPTION 'Vendeur introuvable';
    END IF;

    IF v_retrait.paiement_declare_at IS NULL
       OR v_retrait.paiement_declare_par IS NULL THEN
        RAISE EXCEPTION 'Aucune déclaration de paiement à examiner';
    END IF;

    SELECT *
    INTO v_mouvement
    FROM public.rocy_mouvements_vendeurs
    WHERE retrait_id = p_retrait_id
      AND type_mouvement = 'debit_retrait'
    FOR UPDATE;

    IF NOT FOUND
       OR v_mouvement.vendeur_id IS DISTINCT FROM v_vendeur_id
       OR v_mouvement.montant IS DISTINCT FROM v_retrait.montant::bigint
       OR v_mouvement.statut <> 'en_attente' THEN
        RAISE EXCEPTION 'Réservation financière incohérente ou déjà traitée';
    END IF;

    IF p_decision = 'paiement_confirme' THEN

        IF v_retrait.moyen_paiement_effectif = 'FedaPay' THEN

            IF v_retrait.paiement_verifie_prestataire IS NOT TRUE
               OR v_retrait.date_verification_prestataire IS NULL
               OR NULLIF(trim(v_retrait.reference_prestataire), '') IS NULL THEN
                RAISE EXCEPTION 'Paiement FedaPay non vérifié par le prestataire';
            END IF;

            v_reference := trim(v_retrait.reference_prestataire);

        ELSE

            IF NULLIF(trim(v_retrait.reference_paiement_manuel), '') IS NULL
               OR NULLIF(trim(v_retrait.preuve_paiement_path), '') IS NULL THEN
                RAISE EXCEPTION 'Référence et preuve du paiement manuel obligatoires';
            END IF;

            SELECT EXISTS (
                SELECT 1
                FROM storage.objects
                WHERE bucket_id = 'preuves_retraits'
                  AND name = v_retrait.preuve_paiement_path
            )
            INTO v_preuve_existe;

            IF NOT v_preuve_existe THEN
                RAISE EXCEPTION 'Preuve de paiement introuvable dans le stockage';
            END IF;

            v_reference := trim(v_retrait.reference_paiement_manuel);

        END IF;

        UPDATE public.rocy_mouvements_vendeurs
        SET statut = 'confirme',
            reference_externe = v_reference,
            confirme_at = v_date_decision,
            details = COALESCE(details, '{}'::jsonb)
                || jsonb_build_object(
                    'reservation_active', false,
                    'reservation_confirmee', true,
                    'date_confirmation', v_date_decision,
                    'confirme_par', v_admin_id,
                    'reference_paiement', v_reference,
                    'decision_apres_contestation', true,
                    'motif_decision_admin', trim(p_motif)
                )
        WHERE id = v_mouvement.id;

        UPDATE public.retraits
        SET statut = 'paye',
            reference_paiement = v_reference,
            date_paiement = v_date_decision,
            admin_paiement_id = v_admin_id,
            confirmation_vendeur_statut = 'cloture_admin',
            confirmation_vendeur_at = v_date_decision,
            cloture_admin_at = v_date_decision,
            cloture_admin_id = v_admin_id,
            cloture_admin_motif = trim(p_motif)
        WHERE id = p_retrait_id;

    ELSE

        UPDATE public.rocy_mouvements_vendeurs
        SET statut = 'annule',
            details = COALESCE(details, '{}'::jsonb)
                || jsonb_build_object(
                    'reservation_active', false,
                    'reservation_liberee', true,
                    'date_liberation', v_date_decision,
                    'liberee_par', v_admin_id,
                    'decision_apres_contestation', true,
                    'motif_decision_admin', trim(p_motif)
                )
        WHERE id = v_mouvement.id;

        UPDATE public.retraits
        SET statut = 'refuse',
            confirmation_vendeur_statut = 'cloture_admin',
            confirmation_vendeur_at = v_date_decision,
            cloture_admin_at = v_date_decision,
            cloture_admin_id = v_admin_id,
            cloture_admin_motif = trim(p_motif)
        WHERE id = p_retrait_id;

    END IF;

    INSERT INTO public.rocy_journal_financier (
        acteur_id,
        action,
        montant,
        resultat,
        details,
        retrait_id
    )
    VALUES (
        v_admin_id,
        CASE
            WHEN p_decision = 'paiement_confirme'
                THEN 'retrait_contestation_resolue_paiement_confirme'
            ELSE 'retrait_contestation_resolue_paiement_non_effectue'
        END,
        v_retrait.montant::bigint,
        CASE
            WHEN p_decision = 'paiement_confirme'
                THEN 'paiement_confirme_apres_examen_contestation'
            ELSE 'paiement_non_effectue_reservation_annulee'
        END,
        jsonb_build_object(
            'vendeur_id', v_vendeur_id,
            'decision', p_decision,
            'motif_admin', trim(p_motif),
            'contestation_vendeur', v_retrait.contestation_vendeur_note,
            'moyen_paiement', v_retrait.moyen_paiement_effectif,
            'reference_paiement', v_reference,
            'preuve_paiement_path', v_retrait.preuve_paiement_path,
            'transfert_automatique', false,
            'decision_admin_principal', true
        ),
        p_retrait_id
    );

    RETURN jsonb_build_object(
        'success', true,
        'retrait_id', p_retrait_id,
        'decision', p_decision,
        'statut_final',
            CASE
                WHEN p_decision = 'paiement_confirme' THEN 'paye'
                ELSE 'refuse'
            END,
        'message', 'Contestation traitée et décision enregistrée'
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rocy_financier_refuser_retrait(p_id uuid, p_motif text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_retrait public.retraits%ROWTYPE;
    v_mouvement public.rocy_mouvements_vendeurs%ROWTYPE;
    v_acteur uuid;
BEGIN
    v_acteur := auth.uid();

    IF v_acteur IS NULL
       OR (
           v_acteur IS DISTINCT FROM
           '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid
           AND NOT public.rocy_a_permission('retraits.refuser')
       ) THEN
        RAISE EXCEPTION 'Permission de refus de retrait requise.';
    END IF;

    IF p_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant du retrait manquant.';
    END IF;

    IF p_motif IS NULL
       OR length(trim(p_motif)) < 10
       OR length(trim(p_motif)) > 2000 THEN
        RAISE EXCEPTION 'Le motif doit contenir entre 10 et 2000 caractères.';
    END IF;

    SELECT *
    INTO v_retrait
    FROM public.retraits
    WHERE id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Demande de retrait introuvable.';
    END IF;

    IF v_retrait.statut <> 'en_attente' THEN
        RAISE EXCEPTION 'Seul un retrait en attente peut être refusé.';
    END IF;

    IF v_retrait.paiement_declare_at IS NOT NULL THEN
        RAISE EXCEPTION 'Un paiement déjà déclaré ne peut pas être refusé par cette procédure.';
    END IF;

    SELECT *
    INTO v_mouvement
    FROM public.rocy_mouvements_vendeurs
    WHERE retrait_id = p_id
      AND type_mouvement = 'debit_retrait'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Réservation financière introuvable. Refus impossible.';
    END IF;

    IF v_mouvement.vendeur_id IS DISTINCT FROM
       COALESCE(v_retrait.vendeur_id, v_retrait.user_id)
       OR v_mouvement.montant IS DISTINCT FROM v_retrait.montant::bigint THEN
        RAISE EXCEPTION 'Incohérence entre le retrait et sa réservation financière.';
    END IF;

    IF v_mouvement.statut <> 'en_attente' THEN
        RAISE EXCEPTION 'La réservation financière n’est plus en attente.';
    END IF;

    UPDATE public.rocy_mouvements_vendeurs
    SET statut = 'annule',
        details = COALESCE(details, '{}'::jsonb)
          || jsonb_build_object(
              'reservation_active', false,
              'reservation_liberee', true,
              'date_liberation', now(),
              'liberee_par', v_acteur,
              'motif_refus', trim(p_motif)
          )
    WHERE id = v_mouvement.id;

    UPDATE public.retraits
    SET statut = 'refuse'
    WHERE id = p_id;

    INSERT INTO public.rocy_journal_financier (
        acteur_id,
        retrait_id,
        action,
        montant,
        resultat,
        details
    )
    VALUES (
        v_acteur,
        p_id,
        'retrait_refuse_par_gestionnaire_financier',
        v_retrait.montant::bigint,
        'reservation_annulee',
        jsonb_build_object(
            'statut_avant', v_retrait.statut,
            'statut_apres', 'refuse',
            'motif', trim(p_motif),
            'mouvement_id', v_mouvement.id,
            'reservation_liberee', true
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'retrait_id', p_id,
        'statut', 'refuse'
    );
END;
$function$
;
