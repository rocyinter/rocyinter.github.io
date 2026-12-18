CREATE OR REPLACE FUNCTION public.rocy_attribuer_avantage_manuel(p_vendeur_id uuid, p_type_avantage text, p_quantite integer, p_produit_id bigint DEFAULT NULL::bigint, p_duree_mois integer DEFAULT NULL::integer, p_duree_jours integer DEFAULT NULL::integer, p_origine text DEFAULT 'manuel'::text, p_motif text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_uid uuid;
    v_attribution_id uuid;
    v_date_debut timestamptz;
    v_date_fin timestamptz;
    v_date_boost_debut timestamptz;
    v_date_boost_fin timestamptz;
    v_i integer;
    v_statut_produit text;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL
       OR NOT public.rocy_a_permission('avantages.attribuer') THEN
        RAISE EXCEPTION 'Accès non autorisé.';
    END IF;

    IF p_vendeur_id IS NULL THEN
        RAISE EXCEPTION 'Vendeur obligatoire.';
    END IF;

    IF p_quantite IS NULL OR p_quantite <= 0 THEN
        RAISE EXCEPTION 'La quantité doit être supérieure à zéro.';
    END IF;

    IF p_origine NOT IN ('manuel', 'promotion', 'lancement') THEN
        RAISE EXCEPTION 'Origine invalide pour une attribution gratuite.';
    END IF;

    IF p_motif IS NULL OR length(trim(p_motif)) < 3 THEN
        RAISE EXCEPTION 'Un motif précis est obligatoire.';
    END IF;

    IF p_type_avantage NOT IN ('pro', 'boost') THEN
        RAISE EXCEPTION 'Type d’avantage invalide.';
    END IF;

    IF p_type_avantage = 'pro' THEN

        IF p_produit_id IS NOT NULL
           OR p_duree_mois IS NULL
           OR p_duree_mois <= 0
           OR p_duree_jours IS NOT NULL THEN
            RAISE EXCEPTION 'Paramètres PRO invalides.';
        END IF;

        PERFORM 1
        FROM public.profils
        WHERE id = p_vendeur_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Profil du vendeur introuvable.';
        END IF;

        SELECT GREATEST(
            now(),
            COALESCE(MAX(date_fin), now())
        )
        INTO v_date_debut
        FROM public.rocy_avantages_commerciaux
        WHERE vendeur_id = p_vendeur_id
          AND type_avantage = 'pro'
          AND statut = 'actif'
          AND date_fin > now();

        v_date_fin := v_date_debut
                      + make_interval(months => p_duree_mois);

        INSERT INTO public.rocy_avantages_commerciaux (
            vendeur_id,
            type_avantage,
            produit_id,
            paiement_id,
            quantite,
            duree_mois,
            duree_jours,
            montant_attribue,
            origine,
            motif,
            statut,
            date_debut,
            date_fin,
            attribue_par
        )
        VALUES (
            p_vendeur_id,
            'pro',
            NULL,
            NULL,
            p_quantite,
            p_duree_mois,
            NULL,
            0,
            p_origine,
            trim(p_motif),
            'actif',
            v_date_debut,
            v_date_fin,
            v_uid
        )
        RETURNING id INTO v_attribution_id;

        UPDATE public.profils
        SET
            statut_pro = 'pro',
            abonnement = 'pro',
            is_pro = true,
            fin_pro = v_date_fin,
            pro_fin = v_date_fin,
            date_fin_pro = v_date_fin
        WHERE id = p_vendeur_id;

    ELSE

        IF p_produit_id IS NULL
           OR p_duree_jours IS NULL
           OR p_duree_jours <= 0
           OR p_duree_mois IS NOT NULL THEN
            RAISE EXCEPTION 'Paramètres BOOST invalides.';
        END IF;

        SELECT statut
        INTO v_statut_produit
        FROM public.produits
        WHERE id = p_produit_id
          AND (
              vendeur_id = p_vendeur_id
              OR user_id = p_vendeur_id
          )
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Produit introuvable ou ne appartenant pas au vendeur.';
        END IF;

        IF v_statut_produit IS DISTINCT FROM 'en_ligne' THEN
            RAISE EXCEPTION 'Le BOOST manuel est réservé aux articles actuellement en ligne.';
        END IF;

        SELECT GREATEST(
            now(),
            COALESCE(MAX(date_fin), now())
        )
        INTO v_date_debut
        FROM public.boosts
        WHERE produit_id = p_produit_id
          AND statut = 'actif'
          AND date_fin > now();

        v_date_fin := v_date_debut
                      + make_interval(days => p_quantite * p_duree_jours);

        INSERT INTO public.rocy_avantages_commerciaux (
            vendeur_id,
            type_avantage,
            produit_id,
            paiement_id,
            quantite,
            duree_mois,
            duree_jours,
            montant_attribue,
            origine,
            motif,
            statut,
            date_debut,
            date_fin,
            attribue_par
        )
        VALUES (
            p_vendeur_id,
            'boost',
            p_produit_id,
            NULL,
            p_quantite,
            NULL,
            p_duree_jours,
            0,
            p_origine,
            trim(p_motif),
            'actif',
            v_date_debut,
            v_date_fin,
            v_uid
        )
        RETURNING id INTO v_attribution_id;

        FOR v_i IN 1..p_quantite LOOP
            v_date_boost_debut :=
                v_date_debut
                + make_interval(days => (v_i - 1) * p_duree_jours);

            v_date_boost_fin :=
                v_date_boost_debut
                + make_interval(days => p_duree_jours);

            INSERT INTO public.boosts (
                vendeur_id,
                produit_id,
                attribution_id,
                type_boost,
                montant_boost,
                date_debut,
                date_fin,
                statut
            )
            VALUES (
                p_vendeur_id,
                p_produit_id,
                v_attribution_id,
                'manuel',
                0,
                v_date_boost_debut,
                v_date_boost_fin,
                'actif'
            );
        END LOOP;

        UPDATE public.produits
        SET
            boost = true,
            boost_debut = v_date_debut,
            boost_fin = v_date_fin,
            is_boosted = true,
            boost_actif = true,
            boost_paye = false
        WHERE id = p_produit_id;

    END IF;

    RETURN v_attribution_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rocy_attribuer_avantage_manuel_v3(p_vendeur_id uuid, p_type_avantage text, p_quantite integer, p_cle_idempotence text, p_produit_id bigint DEFAULT NULL::bigint, p_duree_mois integer DEFAULT NULL::integer, p_duree_jours integer DEFAULT NULL::integer, p_origine text DEFAULT 'manuel'::text, p_motif text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_existante public.rocy_avantages_commerciaux%ROWTYPE;
    v_avantage_id uuid;
    v_boost_fin timestamptz;
    v_debut timestamptz;
    v_fin timestamptz;
    v_statut text;
    v_i integer;
    v_statut_produit text;
    v_mois_total integer;
BEGIN
    IF v_admin_id IS NULL
       OR NOT public.rocy_a_permission('avantages.attribuer') THEN
        RAISE EXCEPTION 'Permission insuffisante';
    END IF;

    IF p_cle_idempotence IS NULL
       OR length(trim(p_cle_idempotence)) < 8
       OR length(p_cle_idempotence) > 200 THEN
        RAISE EXCEPTION 'Clé d’idempotence invalide';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext(p_cle_idempotence));

    SELECT *
    INTO v_existante
    FROM public.rocy_avantages_commerciaux
    WHERE cle_idempotence = p_cle_idempotence;

    IF FOUND THEN
        IF v_existante.vendeur_id IS DISTINCT FROM p_vendeur_id
           OR v_existante.type_avantage IS DISTINCT FROM p_type_avantage
           OR v_existante.produit_id IS DISTINCT FROM p_produit_id
           OR v_existante.quantite IS DISTINCT FROM p_quantite
           OR v_existante.duree_mois IS DISTINCT FROM p_duree_mois
           OR v_existante.duree_jours IS DISTINCT FROM p_duree_jours
           OR v_existante.origine IS DISTINCT FROM p_origine
           OR v_existante.motif IS DISTINCT FROM trim(p_motif) THEN
            RAISE EXCEPTION
                'Cette clé est déjà utilisée pour une autre attribution.';
        END IF;

        RETURN v_existante.id;
    END IF;

    IF p_vendeur_id IS NULL
       OR p_quantite IS NULL
       OR p_quantite <= 0 THEN
        RAISE EXCEPTION 'Vendeur et quantité valides obligatoires';
    END IF;

    IF p_origine NOT IN ('manuel', 'promotion', 'lancement') THEN
        RAISE EXCEPTION 'Origine invalide';
    END IF;

    IF p_motif IS NULL OR length(trim(p_motif)) = 0 THEN
        RAISE EXCEPTION 'Le motif est obligatoire';
    END IF;

    IF p_type_avantage = 'pro' THEN

        IF p_produit_id IS NOT NULL
           OR p_duree_mois IS NULL
           OR p_duree_mois <= 0
           OR p_duree_jours IS NOT NULL THEN
            RAISE EXCEPTION 'Paramètres PRO invalides';
        END IF;

        v_mois_total := p_quantite * p_duree_mois;

        IF v_mois_total > 120 THEN
            RAISE EXCEPTION 'Durée PRO maximale dépassée';
        END IF;

        -- Verrouiller le profil pour éviter les prolongations concurrentes.
        PERFORM 1
        FROM public.profils
        WHERE id = p_vendeur_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Profil vendeur introuvable';
        END IF;

        SELECT GREATEST(
            now(),
            COALESCE(MAX(a.date_fin), now()),
            COALESCE(
                (
                    SELECT GREATEST(
                        COALESCE(p.fin_pro, now()),
                        COALESCE(p.pro_fin, now()),
                        COALESCE(p.date_fin_pro, now())
                    )
                    FROM public.profils p
                    WHERE p.id = p_vendeur_id
                ),
                now()
            )
        )
        INTO v_debut
        FROM public.rocy_avantages_commerciaux a
        WHERE a.vendeur_id = p_vendeur_id
          AND a.type_avantage = 'pro'
          AND a.statut = 'actif'
          AND a.date_fin > now();

        v_fin := v_debut + make_interval(months => v_mois_total);

        INSERT INTO public.rocy_avantages_commerciaux (
            vendeur_id, type_avantage, quantite,
            duree_mois, montant_attribue, origine,
            motif, statut, date_debut, date_fin,
            attribue_par, cle_idempotence
        )
        VALUES (
            p_vendeur_id, 'pro', p_quantite,
            p_duree_mois, 0, p_origine,
            trim(p_motif), 'actif', v_debut, v_fin,
            v_admin_id, p_cle_idempotence
        )
        RETURNING id INTO v_avantage_id;

        UPDATE public.profils
        SET statut_pro = 'pro',
            abonnement = 'pro',
            is_pro = true,
            fin_pro = v_fin,
            pro_fin = v_fin,
            date_fin_pro = v_fin
        WHERE id = p_vendeur_id;

    ELSIF p_type_avantage = 'boost' THEN

        IF p_produit_id IS NULL
           OR p_duree_jours IS NULL
           OR p_duree_jours <= 0
           OR p_duree_mois IS NOT NULL THEN
            RAISE EXCEPTION 'Paramètres BOOST invalides';
        END IF;

        IF p_quantite > 100 OR p_duree_jours > 90 THEN
            RAISE EXCEPTION 'Quantité ou durée BOOST excessive';
        END IF;

        SELECT boost_fin, statut
        INTO v_boost_fin, v_statut_produit
        FROM public.produits
        WHERE id = p_produit_id
          AND (vendeur_id = p_vendeur_id OR user_id = p_vendeur_id)
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Produit introuvable ou non détenu par ce vendeur';
        END IF;

        IF v_statut_produit IS DISTINCT FROM 'en_ligne' THEN
            RAISE EXCEPTION 'Le BOOST manuel est réservé aux articles actuellement en ligne.';
        END IF;

        SELECT GREATEST(
            now(),
            COALESCE(MAX(date_fin), now()),
            COALESCE(
                CASE WHEN v_boost_fin > now()
                     THEN v_boost_fin
                     ELSE now()
                END,
                now()
            )
        )
        INTO v_debut
        FROM public.boosts
        WHERE produit_id = p_produit_id
          AND statut IN ('actif', 'programme')
          AND date_fin > now();

        v_fin := v_debut
                 + make_interval(days => p_quantite * p_duree_jours);

        INSERT INTO public.rocy_avantages_commerciaux (
            vendeur_id, type_avantage, produit_id, quantite,
            duree_jours, montant_attribue, origine,
            motif, statut, date_debut, date_fin,
            attribue_par, cle_idempotence
        )
        VALUES (
            p_vendeur_id, 'boost', p_produit_id, p_quantite,
            p_duree_jours, 0, p_origine,
            trim(p_motif), 'actif', v_debut, v_fin,
            v_admin_id, p_cle_idempotence
        )
        RETURNING id INTO v_avantage_id;

        FOR v_i IN 1..p_quantite LOOP

            v_fin := v_debut + make_interval(days => p_duree_jours);

            IF v_debut <= now() THEN
                v_statut := 'actif';
            ELSE
                v_statut := 'programme';
            END IF;

            INSERT INTO public.boosts (
                annonce_id, produit_id, vendeur_id,
                attribution_id, type_boost, montant_boost,
                date_debut, date_fin, statut
            )
            VALUES (
                NULL, p_produit_id, p_vendeur_id,
                v_avantage_id, 'manuel', 0,
                v_debut, v_fin, v_statut
            );

            v_debut := v_fin;
        END LOOP;

        UPDATE public.produits
        SET boost = EXISTS (
                SELECT 1 FROM public.boosts
                WHERE produit_id = p_produit_id
                  AND statut = 'actif'
                  AND date_debut <= now()
                  AND date_fin > now()
            ),
            boost_debut = (
                SELECT MIN(date_debut)
                FROM public.boosts
                WHERE produit_id = p_produit_id
                  AND statut = 'actif'
                  AND date_debut <= now()
                  AND date_fin > now()
            ),
            boost_fin = (
                SELECT MAX(date_fin)
                FROM public.boosts
                WHERE produit_id = p_produit_id
                  AND statut = 'actif'
                  AND date_debut <= now()
                  AND date_fin > now()
            ),
            is_boosted = EXISTS (
                SELECT 1 FROM public.boosts
                WHERE produit_id = p_produit_id
                  AND statut = 'actif'
                  AND date_debut <= now()
                  AND date_fin > now()
            ),
            boost_actif = EXISTS (
                SELECT 1 FROM public.boosts
                WHERE produit_id = p_produit_id
                  AND statut = 'actif'
                  AND date_debut <= now()
                  AND date_fin > now()
            )
        WHERE id = p_produit_id;

    ELSE
        RAISE EXCEPTION 'Type d’avantage invalide';
    END IF;

    RETURN v_avantage_id;
END;
$function$
;
