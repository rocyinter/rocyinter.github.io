CREATE OR REPLACE FUNCTION public.rocy_attribuer_avantage_manuel_v2(p_vendeur_id uuid, p_type_avantage text, p_quantite integer, p_produit_id bigint DEFAULT NULL::bigint, p_duree_mois integer DEFAULT NULL::integer, p_duree_jours integer DEFAULT NULL::integer, p_origine text DEFAULT 'manuel'::text, p_motif text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_avantage_id uuid;
    v_produit_vendeur uuid;
    v_boost_fin timestamptz;
    v_debut timestamptz;
    v_fin timestamptz;
    v_statut text;
    v_i integer;
    v_mois_total integer;
BEGIN
    IF v_admin_id IS NULL
       OR NOT public.rocy_a_permission('avantages.attribuer') THEN
        RAISE EXCEPTION 'Permission insuffisante';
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
        RAISE EXCEPTION 'Le motif de l’attribution est obligatoire';
    END IF;

    IF p_type_avantage = 'pro' THEN

        IF p_produit_id IS NOT NULL
           OR p_duree_mois IS NULL
           OR p_duree_mois <= 0 THEN
            RAISE EXCEPTION 'Paramètres PRO invalides';
        END IF;

        v_mois_total := p_quantite * p_duree_mois;

        IF v_mois_total > 120 THEN
            RAISE EXCEPTION 'Durée PRO maximale dépassée';
        END IF;

        -- Verrouiller le profil pour éviter les attributions PRO simultanées
        -- qui pourraient se chevaucher et écraser la date de fin.
        PERFORM 1
        FROM public.profils
        WHERE id = p_vendeur_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Profil vendeur introuvable';
        END IF;

        -- Prolonger depuis la date de fin la plus éloignée déjà enregistrée,
        -- qu'elle provienne d'une attribution ou des champs historiques du profil.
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
            motif, statut, date_debut, date_fin, attribue_par
        )
        VALUES (
            p_vendeur_id, 'pro', p_quantite,
            p_duree_mois, 0, p_origine,
            trim(p_motif), 'actif', v_debut, v_fin, v_admin_id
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

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Profil vendeur introuvable';
        END IF;

    ELSIF p_type_avantage = 'boost' THEN

        IF p_produit_id IS NULL
           OR p_duree_jours IS NULL
           OR p_duree_jours <= 0 THEN
            RAISE EXCEPTION 'Paramètres BOOST invalides';
        END IF;

        IF p_quantite > 100
           OR p_duree_jours > 90 THEN
            RAISE EXCEPTION 'Quantité ou durée BOOST excessive';
        END IF;

        SELECT vendeur_id, boost_fin
        INTO v_produit_vendeur, v_boost_fin
        FROM public.produits
        WHERE id = p_produit_id
          AND (vendeur_id = p_vendeur_id OR user_id = p_vendeur_id)
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Produit introuvable ou non détenu par ce vendeur';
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

        v_fin := v_debut + make_interval(days => p_quantite * p_duree_jours);

        INSERT INTO public.rocy_avantages_commerciaux (
            vendeur_id, type_avantage, produit_id, quantite,
            duree_jours, montant_attribue, origine,
            motif, statut, date_debut, date_fin, attribue_par
        )
        VALUES (
            p_vendeur_id, 'boost', p_produit_id, p_quantite,
            p_duree_jours, 0, p_origine,
            trim(p_motif), 'actif', v_debut, v_fin, v_admin_id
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
        SET boost = true,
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
