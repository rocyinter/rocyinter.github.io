-- ROCYINTER — intégration des automatisations, déclencheurs et contrôle RLS des messages
-- Corps repris des fonctions actives de Supabase. Les règles métier et fréquences sont conservées.

CREATE OR REPLACE FUNCTION public.rocy_actualiser_abonnements_pro()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_nombre integer := 0;
BEGIN
    UPDATE public.profils p
    SET
        statut_pro = 'expire',
        abonnement = 'gratuit',
        is_pro = false
    WHERE (
        p.statut_pro = 'pro'
        OR p.abonnement = 'pro'
        OR p.is_pro = true
    )
    AND GREATEST(
        COALESCE(p.fin_pro, '-infinity'::timestamptz),
        COALESCE(p.pro_fin, '-infinity'::timestamptz),
        COALESCE(p.date_fin_pro, '-infinity'::timestamptz)
    ) <= now()
    AND NOT EXISTS (
        SELECT 1
        FROM public.rocy_avantages_commerciaux a
        WHERE a.vendeur_id = p.id
          AND a.type_avantage = 'pro'
          AND a.statut = 'actif'
          AND a.date_fin > now()
    );

    GET DIAGNOSTICS v_nombre = ROW_COUNT;

    RETURN v_nombre;
END;
$function$


CREATE OR REPLACE FUNCTION public.rocy_actualiser_boosts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_nombre integer := 0;
    v_modifies integer := 0;
BEGIN
    -- 1. Expirer les BOOST terminés.
    UPDATE public.boosts
    SET statut = 'expire'
    WHERE statut IN ('actif', 'programme')
      AND date_fin <= now();

    GET DIAGNOSTICS v_modifies = ROW_COUNT;
    v_nombre := v_nombre + v_modifies;

    -- 2. Activer les BOOST dont la période a commencé.
    UPDATE public.boosts
    SET statut = 'actif'
    WHERE statut = 'programme'
      AND date_debut <= now()
      AND date_fin > now();

    GET DIAGNOSTICS v_modifies = ROW_COUNT;
    v_nombre := v_nombre + v_modifies;

    -- 3. Synchroniser les produits concernés.
    UPDATE public.produits p
    SET
        boost = EXISTS (
            SELECT 1
            FROM public.boosts b
            WHERE b.produit_id = p.id
              AND b.statut = 'actif'
              AND b.date_debut <= now()
              AND b.date_fin > now()
        ),
        is_boosted = EXISTS (
            SELECT 1
            FROM public.boosts b
            WHERE b.produit_id = p.id
              AND b.statut = 'actif'
              AND b.date_debut <= now()
              AND b.date_fin > now()
        ),
        boost_actif = EXISTS (
            SELECT 1
            FROM public.boosts b
            WHERE b.produit_id = p.id
              AND b.statut = 'actif'
              AND b.date_debut <= now()
              AND b.date_fin > now()
        ),
        boost_debut = (
            SELECT MIN(b.date_debut)
            FROM public.boosts b
            WHERE b.produit_id = p.id
              AND b.statut = 'actif'
              AND b.date_debut <= now()
              AND b.date_fin > now()
        ),
        boost_fin = (
            SELECT MAX(b.date_fin)
            FROM public.boosts b
            WHERE b.produit_id = p.id
              AND b.statut = 'actif'
              AND b.date_debut <= now()
              AND b.date_fin > now()
        )
    WHERE EXISTS (
        SELECT 1
        FROM public.boosts b
        WHERE b.produit_id = p.id
    );

    RETURN v_nombre;
END;
$function$


CREATE OR REPLACE FUNCTION public.rocy_message_profil_existe(p_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.profils
        WHERE id::TEXT = p_id
    );
$function$


CREATE OR REPLACE FUNCTION public.rocy_notification_creer_interne(p_destinataire_id uuid, p_type text, p_titre text, p_message text, p_reference_type text DEFAULT NULL::text, p_reference_id uuid DEFAULT NULL::uuid, p_donnees jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_notification_id uuid;
BEGIN
    IF p_destinataire_id IS NULL THEN
        RAISE EXCEPTION 'Destinataire obligatoire';
    END IF;

    IF NULLIF(trim(p_type), '') IS NULL
       OR length(p_type) > 100 THEN
        RAISE EXCEPTION 'Type de notification invalide';
    END IF;

    IF NULLIF(trim(p_titre), '') IS NULL
       OR length(p_titre) > 200 THEN
        RAISE EXCEPTION 'Titre de notification invalide';
    END IF;

    IF NULLIF(trim(p_message), '') IS NULL
       OR length(p_message) > 5000 THEN
        RAISE EXCEPTION 'Message de notification invalide';
    END IF;

    INSERT INTO public.notifications_utilisateurs (
        destinataire_id,
        type,
        titre,
        message,
        reference_type,
        reference_id,
        donnees
    )
    VALUES (
        p_destinataire_id,
        trim(p_type),
        trim(p_titre),
        trim(p_message),
        NULLIF(trim(p_reference_type), ''),
        p_reference_id,
        COALESCE(p_donnees, '{}'::jsonb)
    )
    ON CONFLICT (
        destinataire_id,
        type,
        reference_type,
        reference_id
    )
    WHERE reference_id IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_notification_id;

    RETURN v_notification_id;
END;
$function$


CREATE OR REPLACE FUNCTION public.rocy_retrait_notifier_changement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_vendeur_id uuid;
    v_type text;
    v_titre text;
    v_message text;
BEGIN
    v_vendeur_id := COALESCE(NEW.vendeur_id, NEW.user_id);

    IF v_vendeur_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.confirmation_vendeur_statut
       IS NOT DISTINCT FROM OLD.confirmation_vendeur_statut THEN
        RETURN NEW;
    END IF;

    IF NEW.confirmation_vendeur_statut = 'confirme' THEN

        v_type := 'retrait_reception_confirmee';
        v_titre := 'Réception du paiement confirmée';
        v_message := 'Vous avez confirmé la réception du paiement de votre retrait. Le retrait est enregistré comme payé.';

    ELSIF NEW.confirmation_vendeur_statut = 'conteste' THEN

        v_type := 'retrait_contestation_ouverte';
        v_titre := 'Contestation de retrait enregistrée';
        v_message := 'Votre contestation a été enregistrée. Le retrait reste en attente de décision de l’administration.';

    ELSIF NEW.confirmation_vendeur_statut = 'cloture_admin' THEN

        IF OLD.confirmation_vendeur_statut = 'conteste' THEN

            IF NEW.statut = 'paye' THEN
                v_type := 'retrait_contestation_paiement_confirme';
                v_titre := 'Décision sur votre contestation';
                v_message := 'Après examen de votre contestation, l’administration a confirmé le paiement du retrait.';
            ELSE
                v_type := 'retrait_contestation_paiement_non_effectue';
                v_titre := 'Décision sur votre contestation';
                v_message := 'Après examen de votre contestation, l’administration a conclu que le paiement n’a pas été effectué. La réservation financière a été annulée.';
            END IF;

        ELSE

            v_type := 'retrait_cloture_admin';
            v_titre := 'Retrait clôturé par l’administration';
            v_message := 'Le délai de confirmation est arrivé à expiration. L’administration a procédé à la clôture après vérification des éléments disponibles.';

        END IF;

    ELSE
        RETURN NEW;
    END IF;

    PERFORM public.rocy_notification_creer_interne(
        v_vendeur_id,
        v_type,
        v_titre,
        v_message,
        'retrait',
        NEW.id,
        jsonb_build_object(
            'montant', NEW.montant,
            'statut_retrait', NEW.statut,
            'confirmation_vendeur', NEW.confirmation_vendeur_statut,
            'date_changement', now()
        )
    );

    RETURN NEW;
END;
$function$


CREATE OR REPLACE FUNCTION public.rocy_retraits_alerter_admin_72h()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    r record;
    v_nombre integer := 0;
BEGIN
    FOR r IN
        SELECT
            id,
            montant,
            COALESCE(vendeur_id, user_id) AS vendeur_id,
            date_limite_confirmation
        FROM public.retraits
        WHERE statut = 'en_attente'
          AND confirmation_vendeur_statut = 'en_attente'
          AND paiement_declare_at IS NOT NULL
          AND date_limite_confirmation IS NOT NULL
          AND date_limite_confirmation <= now()
          AND moyen_paiement_effectif IN (
              'virement_bancaire',
              'mobile_money',
              'autre'
          )
        FOR UPDATE SKIP LOCKED
    LOOP
        PERFORM public.rocy_notification_creer_interne(
            '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid,
            'retrait_echeance_72h_admin',
            'Action administrative requise : retrait arrivé à échéance',
            'Un retrait attend toujours la confirmation du vendeur après expiration du délai de 72 heures. Vérifiez le paiement, les justificatifs et appliquez la procédure administrative appropriée.',
            'retrait',
            r.id,
            jsonb_build_object(
                'montant', r.montant,
                'vendeur_id', r.vendeur_id,
                'date_limite_confirmation', r.date_limite_confirmation
            )
        );

        v_nombre := v_nombre + 1;
    END LOOP;

    RETURN v_nombre;
END;
$function$


CREATE OR REPLACE FUNCTION public.rocy_retraits_envoyer_relances()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    r record;
    v_vendeur_id uuid;
    v_nombre integer := 0;
BEGIN
    FOR r IN
        SELECT
            id,
            vendeur_id,
            user_id,
            montant,
            paiement_declare_at,
            date_limite_confirmation,
            relance_24h_at,
            relance_48h_at
        FROM public.retraits
        WHERE statut = 'en_attente'
          AND confirmation_vendeur_statut = 'en_attente'
          AND paiement_declare_at IS NOT NULL
          AND date_limite_confirmation IS NOT NULL
          AND moyen_paiement_effectif IN (
              'virement_bancaire',
              'mobile_money',
              'autre'
          )
          AND now() < date_limite_confirmation
          AND paiement_declare_at <= now() - interval '24 hours'
          AND (
              relance_24h_at IS NULL
              OR relance_48h_at IS NULL
          )
        FOR UPDATE SKIP LOCKED
    LOOP
        v_vendeur_id := COALESCE(r.vendeur_id, r.user_id);

        IF v_vendeur_id IS NULL THEN
            CONTINUE;
        END IF;

        IF r.paiement_declare_at <= now() - interval '48 hours'
           AND r.relance_48h_at IS NULL THEN

            PERFORM public.rocy_notification_creer_interne(
                v_vendeur_id,
                'retrait_relance_48h',
                'Deuxième rappel : confirmation de votre retrait',
                'Votre retrait attend toujours votre réponse après 48 heures. Merci de confirmer la réception ou de contester avant la fin du délai de 72 heures.',
                'retrait',
                r.id,
                jsonb_build_object(
                    'montant', r.montant,
                    'heures_ecoulees', 48
                )
            );

            UPDATE public.retraits
            SET
                relance_24h_at = COALESCE(relance_24h_at, now()),
                relance_48h_at = now()
            WHERE id = r.id;

            v_nombre := v_nombre + 1;

        ELSIF r.relance_24h_at IS NULL THEN

            PERFORM public.rocy_notification_creer_interne(
                v_vendeur_id,
                'retrait_relance_24h',
                'Rappel : confirmation de votre retrait',
                'Un paiement a été déclaré pour votre retrait depuis 24 heures. Vérifiez la preuve et confirmez sa réception ou contestez si nécessaire.',
                'retrait',
                r.id,
                jsonb_build_object(
                    'montant', r.montant,
                    'heures_ecoulees', 24
                )
            );

            UPDATE public.retraits
            SET relance_24h_at = now()
            WHERE id = r.id;

            v_nombre := v_nombre + 1;
        END IF;
    END LOOP;

    RETURN v_nombre;
END;
$function$


CREATE OR REPLACE FUNCTION public.rocy_securiser_creation_profil()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid;
  v_email text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_uid := auth.uid();
    IF v_uid IS NULL OR NEW.id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Création de profil non autorisée.';
    END IF;

    NEW.role := COALESCE(NEW.role, 'acheteur');
    IF NEW.role NOT IN ('acheteur', 'vendeur') THEN
      RAISE EXCEPTION 'Le rôle initial doit être acheteur ou vendeur.';
    END IF;

    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = v_uid;
    IF v_email IS NOT NULL THEN NEW.email := v_email; END IF;

    NEW.email_technique := COALESCE(NEW.email, '') ILIKE '%@rocyinter.bj';
    NEW.solde := 0;
    NEW.statut := 'gratuit';
    NEW.type_compte := 'gratuit';
    NEW.abonnement := 'gratuit';
    NEW.statut_vendeur := 'gratuit';
    NEW.statut_pro := 'gratuit';
    NEW.fin_pro := NULL;
    NEW.pro_fin := NULL;
    NEW.date_fin_pro := NULL;
    NEW.demande_pro := false;
    NEW.is_pro := false;
    NEW.kyc_statut := 'non_verifie';
    NEW.kyc_verifie := false;
    NEW.kyc_date := NULL;
    NEW.kyc_type := NULL;
    NEW.kyc_numero := NULL;
    NEW.piece_identite_url := NULL;
    NEW.tel_verifie := false;
    NEW.email_verifie := false;
    NEW.compte_bloque := false;
    NEW.code_verif_email := NULL;
    NEW.code_verif_tel := NULL;
    NEW.code_verif_email_exp := NULL;
    NEW.code_verif_tel_exp := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.email_technique := COALESCE(NEW.email, '') ILIKE '%@rocyinter.bj';
  END IF;
  RETURN NEW;
END;
$function$


CREATE OR REPLACE FUNCTION public.sauver_message_supprime()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
begin
  insert into public.messages_archive (
    message_id, produit_id, auteur_email, destinataire_email,
    contenu, audio_url, media_url, media_type, duree,
    date_originale, supprime_par
  ) values (
    OLD.id, OLD.produit_id, OLD.auteur_email, OLD.destinataire_email,
    OLD.contenu, OLD.audio_url, OLD.media_url, OLD.media_type, OLD.duree,
    OLD.created_at, 'tentative_suppression'
  );
  return OLD;
end;
$function$


-- Schéma interne non exposé par l'API REST : helper appelé uniquement par la politique RLS.
CREATE SCHEMA IF NOT EXISTS rocy_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA rocy_private FROM PUBLIC;
REVOKE ALL ON SCHEMA rocy_private FROM anon;
GRANT USAGE ON SCHEMA rocy_private TO authenticated;

CREATE OR REPLACE FUNCTION rocy_private.message_profil_existe(p_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.profils p
       WHERE p.id::text = p_id
     );
$function$;

REVOKE ALL ON FUNCTION rocy_private.message_profil_existe(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rocy_private.message_profil_existe(text) TO authenticated;

-- Conditions d'envoi inchangées ; seul le helper non exécutable par authenticated est remplacé.
ALTER POLICY messages_envoi_participants ON public.messages
WITH CHECK (
  auteur_id = auth.uid()
  AND lower(auteur_email) = lower(auth.jwt() ->> 'email')
  AND produit_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.produits p
    WHERE p.id = messages.produit_id
      AND p.vendeur_id::text = messages.vendeur_id
      AND (
        (auth.uid()::text <> p.vendeur_id::text
          AND messages.destinataire_id = p.vendeur_id::text)
        OR
        (auth.uid()::text = p.vendeur_id::text
          AND messages.destinataire_id <> auth.uid()::text
          AND rocy_private.message_profil_existe(messages.destinataire_id))
      )
  )
  AND NOT public.rocy_compte_est_bloque()
);

-- Recréation idempotente des trois triggers, mêmes événements et mêmes fonctions.
DROP TRIGGER IF EXISTS trigger_rocy_securiser_creation_profil ON public.profils;
CREATE TRIGGER trigger_rocy_securiser_creation_profil
BEFORE INSERT OR UPDATE ON public.profils
FOR EACH ROW EXECUTE FUNCTION public.rocy_securiser_creation_profil();

DROP TRIGGER IF EXISTS trigger_sauver_suppression ON public.messages;
CREATE TRIGGER trigger_sauver_suppression
BEFORE DELETE ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.sauver_message_supprime();

DROP TRIGGER IF EXISTS trg_rocy_retrait_notifier_changement ON public.retraits;
CREATE TRIGGER trg_rocy_retrait_notifier_changement
AFTER UPDATE OF confirmation_vendeur_statut ON public.retraits
FOR EACH ROW EXECUTE FUNCTION public.rocy_retrait_notifier_changement();

-- Remplacement par nom pour éviter tout doublon, avec les fréquences déjà actives.
DO $jobs$
DECLARE j record;
BEGIN
  FOR j IN
    SELECT jobid FROM cron.job
    WHERE jobname IN (
      'rocy_actualiser_abonnements_pro_5min',
      'rocy_actualiser_boosts_5min',
      'rocy_retraits_alerte_admin_72h',
      'rocy_retraits_relances_15min'
    )
  LOOP
    PERFORM cron.unschedule(j.jobid);
  END LOOP;
END;
$jobs$;

SELECT cron.schedule('rocy_actualiser_abonnements_pro_5min','*/5 * * * *','SELECT public.rocy_actualiser_abonnements_pro();');
SELECT cron.schedule('rocy_actualiser_boosts_5min','*/5 * * * *','SELECT public.rocy_actualiser_boosts();');
SELECT cron.schedule('rocy_retraits_alerte_admin_72h','*/15 * * * *','SELECT public.rocy_retraits_alerter_admin_72h();');
SELECT cron.schedule('rocy_retraits_relances_15min','*/15 * * * *','SELECT public.rocy_retraits_envoyer_relances();');
