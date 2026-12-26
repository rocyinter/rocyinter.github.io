-- Align seller verification badges and withdrawal eligibility by seller type.
-- Individuals: verified phone + approved personal KYC; email is optional.
-- Companies: verified real email + verified phone + approved personal KYC
-- + latest approved IFU and RCCM documents.

CREATE OR REPLACE FUNCTION public.rocy_boutique_publique(p_vendeur_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_profil jsonb;
  v_articles jsonb;
  v_avis jsonb;
  v_abonnements jsonb;
BEGIN
  IF p_vendeur_id IS NULL THEN
    RAISE EXCEPTION 'Identifiant vendeur invalide.';
  END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'nom', COALESCE(NULLIF(pr.nom_entreprise,''), NULLIF(pr.nom_complet,''), NULLIF(pr.nom,''), 'Vendeur ROCYINTER'),
    'type_vendeur', pr.type_vendeur,
    'photo_profil', pr.photo_profil,
    'pays', pr.pays,
    'ville', pr.ville,
    'created_at', pr.created_at,
    'vendeur_verifie',
      CASE
        WHEN pr.type_vendeur = 'entreprise' THEN
          COALESCE(pr.kyc_verifie, false)
          AND pr.kyc_statut = 'verifie'
          AND pr.tel_verifie IS TRUE
          AND NULLIF(BTRIM(pr.telephone), '') IS NOT NULL
          AND NULLIF(BTRIM(pr.email_entreprise), '') IS NOT NULL
          AND COALESCE(pr.email_technique, false) IS FALSE
          AND EXISTS (
            SELECT 1
            FROM auth.users au
            WHERE au.id = pr.id
              AND au.email_confirmed_at IS NOT NULL
              AND LOWER(COALESCE(au.email, '')) NOT LIKE '%@rocyinter.bj'
          )
          AND NULLIF(BTRIM(pr.ifu_entreprise), '') IS NOT NULL
          AND NULLIF(BTRIM(pr.rccm_entreprise), '') IS NOT NULL
          AND pr.entreprise_statut_kyc = 'verifie'
          AND dernier_ifu.statut = 'verifie'
          AND dernier_rccm.statut = 'verifie'
        ELSE
          COALESCE(pr.kyc_verifie, false)
          AND pr.kyc_statut = 'verifie'
          AND pr.tel_verifie IS TRUE
          AND NULLIF(BTRIM(pr.telephone), '') IS NOT NULL
      END
  )
  INTO v_profil
  FROM public.profils pr
  LEFT JOIN LATERAL (
    SELECT d.statut
    FROM public.rocy_documents_entreprise d
    WHERE d.user_id = pr.id AND d.document_type = 'ifu'
    ORDER BY d.soumis_le DESC, d.created_at DESC
    LIMIT 1
  ) dernier_ifu ON true
  LEFT JOIN LATERAL (
    SELECT d.statut
    FROM public.rocy_documents_entreprise d
    WHERE d.user_id = pr.id AND d.document_type = 'rccm'
    ORDER BY d.soumis_le DESC, d.created_at DESC
    LIMIT 1
  ) dernier_rccm ON true
  WHERE pr.id = p_vendeur_id
    AND pr.role = 'vendeur'
    AND COALESCE(pr.compte_bloque,false) = false;

  IF v_profil IS NULL THEN
    RAISE EXCEPTION 'Boutique introuvable ou indisponible.';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC), '[]'::jsonb)
  INTO v_articles
  FROM public.rocy_catalogue_public c
  JOIN public.produits p ON p.id = c.id
  WHERE COALESCE(p.vendeur_id,p.user_id) = p_vendeur_id;

  SELECT public.rocy_stats_abonnement_vendeur(p_vendeur_id)
  INTO v_abonnements;

  SELECT public.rocy_stats_avis_vendeur(p_vendeur_id)
  INTO v_avis;

  RETURN jsonb_build_object(
    'vendeur', v_profil,
    'articles', COALESCE(v_articles,'[]'::jsonb),
    'abonnements', COALESCE(v_abonnements,'{"abonnes":0,"suivi":false}'::jsonb),
    'avis', COALESCE(v_avis,'{"moyenne":0,"nombre_avis":0}'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_demander_retrait(p_montant numeric, p_methode text, p_numero text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_user_id uuid;
    v_profil public.profils%ROWTYPE;
    v_retrait_id uuid;
    v_montant bigint;
    v_solde_disponible numeric;
    v_methode text;
    v_numero text;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Connexion obligatoire.';
    END IF;

    IF p_montant IS NULL
       OR p_montant <= 0
       OR p_montant <> trunc(p_montant)
       OR p_montant > 9223372036854775807 THEN
        RAISE EXCEPTION 'Montant de retrait invalide.';
    END IF;

    v_montant := p_montant::bigint;
    v_methode := NULLIF(trim(p_methode), '');
    v_numero := NULLIF(trim(p_numero), '');

    IF v_methode IS NULL OR length(v_methode) > 100 THEN
        RAISE EXCEPTION 'Méthode de retrait invalide.';
    END IF;

    IF v_numero IS NULL OR length(v_numero) > 200 THEN
        RAISE EXCEPTION 'Coordonnées de retrait invalides.';
    END IF;

    SELECT *
    INTO v_profil
    FROM public.profils
    WHERE id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profil vendeur introuvable.';
    END IF;

    IF v_profil.role IS DISTINCT FROM 'vendeur' THEN
        RAISE EXCEPTION 'Seuls les vendeurs peuvent demander un retrait.';
    END IF;

    IF v_profil.compte_bloque IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'Votre compte est bloqué. Retrait impossible.';
    END IF;

    IF v_profil.type_vendeur NOT IN ('particulier', 'entreprise') THEN
        RAISE EXCEPTION 'Type de vendeur invalide. Retrait impossible.';
    END IF;

    -- Le téléphone vérifié et le KYC personnel sont obligatoires pour tous.
    IF COALESCE(v_profil.tel_verifie,false) IS DISTINCT FROM true
       OR NULLIF(BTRIM(v_profil.telephone), '') IS NULL THEN
        RAISE EXCEPTION 'Retrait impossible : numéro de téléphone non vérifié.';
    END IF;

    IF COALESCE(v_profil.kyc_verifie,false) IS DISTINCT FROM true
       OR v_profil.kyc_statut IS DISTINCT FROM 'verifie' THEN
        RAISE EXCEPTION 'Retrait impossible : vérification KYC non validée.';
    END IF;

    -- L'adresse e-mail est une exigence supplémentaire réservée aux entreprises.
    IF v_profil.type_vendeur = 'entreprise' THEN
        PERFORM public.rocy_synchroniser_email_profil();

        SELECT *
        INTO v_profil
        FROM public.profils
        WHERE id = v_user_id
        FOR UPDATE;

        IF COALESCE(v_profil.email_verifie,false) IS DISTINCT FROM true
           OR COALESCE(v_profil.email_technique,false) IS DISTINCT FROM false
           OR NULLIF(BTRIM(v_profil.email_entreprise), '') IS NULL THEN
            RAISE EXCEPTION 'Retrait impossible : adresse e-mail réelle de l’entreprise non vérifiée.';
        END IF;

        IF NULLIF(BTRIM(v_profil.ifu_entreprise), '') IS NULL
           OR NULLIF(BTRIM(v_profil.rccm_entreprise), '') IS NULL
           OR v_profil.entreprise_statut_kyc IS DISTINCT FROM 'verifie'
           OR NOT EXISTS (
             SELECT 1
             FROM public.rocy_documents_entreprise d
             WHERE d.user_id = v_user_id
               AND d.document_type = 'ifu'
               AND d.statut = 'verifie'
               AND d.id = (
                 SELECT d2.id
                 FROM public.rocy_documents_entreprise d2
                 WHERE d2.user_id = v_user_id AND d2.document_type = 'ifu'
                 ORDER BY d2.soumis_le DESC, d2.created_at DESC
                 LIMIT 1
               )
           )
           OR NOT EXISTS (
             SELECT 1
             FROM public.rocy_documents_entreprise d
             WHERE d.user_id = v_user_id
               AND d.document_type = 'rccm'
               AND d.statut = 'verifie'
               AND d.id = (
                 SELECT d2.id
                 FROM public.rocy_documents_entreprise d2
                 WHERE d2.user_id = v_user_id AND d2.document_type = 'rccm'
                 ORDER BY d2.soumis_le DESC, d2.created_at DESC
                 LIMIT 1
               )
           ) THEN
            RAISE EXCEPTION 'Retrait impossible : IFU et RCCM doivent être fournis et validés.';
        END IF;
    END IF;

    SELECT
        COALESCE(
            SUM(montant) FILTER (
                WHERE type_mouvement = 'credit_vente'
                  AND statut = 'confirme'
            ),
            0
        )
        -
        COALESCE(
            SUM(montant) FILTER (
                WHERE type_mouvement = 'debit_retrait'
                  AND statut IN ('en_attente', 'confirme')
            ),
            0
        )
        -
        COALESCE(
            SUM(montant) FILTER (
                WHERE type_mouvement = 'annulation_credit'
                  AND statut = 'confirme'
            ),
            0
        )
    INTO v_solde_disponible
    FROM public.rocy_mouvements_vendeurs
    WHERE vendeur_id = v_user_id;

    IF v_solde_disponible < v_montant THEN
        RAISE EXCEPTION
            'Solde disponible insuffisant. Solde actuel : %',
            v_solde_disponible;
    END IF;

    INSERT INTO public.retraits (
        vendeur_id,
        user_id,
        montant,
        methode,
        numero,
        statut,
        pays,
        devise
    )
    VALUES (
        v_user_id,
        v_user_id,
        v_montant,
        v_methode,
        v_numero,
        'en_attente',
        COALESCE(v_profil.pays, 'Bénin'),
        'XOF'
    )
    RETURNING id INTO v_retrait_id;

    INSERT INTO public.rocy_mouvements_vendeurs (
        vendeur_id,
        retrait_id,
        type_mouvement,
        montant,
        statut,
        details
    )
    VALUES (
        v_user_id,
        v_retrait_id,
        'debit_retrait',
        v_montant,
        'en_attente',
        jsonb_build_object(
            'origine', 'demande_retrait',
            'reservation_active', true,
            'paiement_effectue', false,
            'paiement_verifie_prestataire', false
        )
    );

    INSERT INTO public.rocy_journal_financier (
        acteur_id,
        retrait_id,
        action,
        montant,
        resultat,
        details
    )
    VALUES (
        v_user_id,
        v_retrait_id,
        'demande_retrait_reservee',
        v_montant,
        'reservation_en_attente',
        jsonb_build_object(
            'methode', v_methode,
            'reservation_active', true,
            'solde_avant_retrait', v_solde_disponible,
            'paiement_effectue', false
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'retrait_id', v_retrait_id,
        'montant', v_montant,
        'statut', 'en_attente',
        'message', 'Demande enregistrée. Montant réservé en attente de traitement.'
    );
END;
$function$;

-- A verified phone must always be tied to a real, non-empty phone number.
DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profils'::regclass
      AND conname = 'profils_tel_verifie_exige_numero'
  ) THEN
    ALTER TABLE public.profils
      ADD CONSTRAINT profils_tel_verifie_exige_numero
      CHECK (
        tel_verifie IS DISTINCT FROM TRUE
        OR NULLIF(BTRIM(telephone), '') IS NOT NULL
      ) NOT VALID;
  END IF;
END;
$constraint$;

ALTER TABLE public.profils
  VALIDATE CONSTRAINT profils_tel_verifie_exige_numero;
