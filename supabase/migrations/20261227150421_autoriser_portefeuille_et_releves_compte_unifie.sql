-- Unified account wallet access: buyer and seller identities can consult their own wallet and financial statements.

-- Withdrawal KYC, company-document, blocked-account and available-balance validations remain enforced.

CREATE OR REPLACE FUNCTION public.rocy_vendeur_resume_solde()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_disponible numeric := 0;
  v_attente numeric := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Connexion obligatoire.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profils WHERE id = v_user_id) THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  SELECT
    COALESCE(SUM(montant) FILTER (
      WHERE type_mouvement = 'credit_vente' AND statut = 'confirme'
    ), 0)
    - COALESCE(SUM(montant) FILTER (
      WHERE type_mouvement = 'debit_retrait' AND statut IN ('en_attente', 'confirme')
    ), 0)
    - COALESCE(SUM(montant) FILTER (
      WHERE type_mouvement = 'annulation_credit' AND statut = 'confirme'
    ), 0),
    COALESCE(SUM(montant) FILTER (
      WHERE type_mouvement = 'credit_vente' AND statut = 'en_attente'
    ), 0)
  INTO v_disponible, v_attente
  FROM public.rocy_mouvements_vendeurs
  WHERE vendeur_id = v_user_id;

  RETURN jsonb_build_object(
    'solde_disponible', GREATEST(v_disponible, 0),
    'montant_en_attente', GREATEST(v_attente, 0),
    'devise', 'XOF'
  );
END;
$function$


REVOKE ALL ON FUNCTION public.rocy_vendeur_resume_solde() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rocy_vendeur_resume_solde() TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_vendeur_lister_releves()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_entrees jsonb;
  v_demandes jsonb;
  v_retraits jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Connexion obligatoire.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profils WHERE id = v_user_id) THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'commande_id', m.commande_id,
    'type_mouvement', m.type_mouvement,
    'montant', m.montant,
    'reference', m.reference_externe,
    'statut', m.statut,
    'date', m.created_at,
    'date_confirmation', m.confirme_at
  ) ORDER BY m.created_at DESC), '[]'::jsonb)
  INTO v_entrees
  FROM public.rocy_mouvements_vendeurs m
  WHERE m.vendeur_id = v_user_id
    AND m.type_mouvement IN ('credit_vente', 'annulation_credit');

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'montant', r.montant,
    'devise', COALESCE(r.devise, 'XOF'),
    'methode', r.methode,
    'statut', r.statut,
    'date_demande', r.created_at,
    'reference', r.reference_paiement_manuel,
    'date_paiement', r.date_paiement,
    'confirmation_vendeur', r.confirmation_vendeur_statut
  ) ORDER BY r.created_at DESC), '[]'::jsonb)
  INTO v_demandes
  FROM public.retraits r
  WHERE r.vendeur_id = v_user_id OR r.user_id = v_user_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'montant', r.montant,
    'devise', COALESCE(r.devise, 'XOF'),
    'methode', COALESCE(r.moyen_paiement_effectif, r.methode),
    'statut', r.statut,
    'date_demande', r.created_at,
    'reference', COALESCE(r.reference_paiement, r.reference_paiement_manuel),
    'date_paiement', r.date_paiement
  ) ORDER BY r.date_paiement DESC NULLS LAST), '[]'::jsonb)
  INTO v_retraits
  FROM public.retraits r
  WHERE (r.vendeur_id = v_user_id OR r.user_id = v_user_id)
    AND (r.statut = 'paye' OR r.date_paiement IS NOT NULL);

  RETURN jsonb_build_object(
    'entrees', v_entrees,
    'demandes_retrait', v_demandes,
    'retraits', v_retraits,
    'devise', 'XOF'
  );
END;
$function$


REVOKE ALL ON FUNCTION public.rocy_vendeur_lister_releves() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rocy_vendeur_lister_releves() TO authenticated;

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
        RAISE EXCEPTION 'Profil introuvable.';
    END IF;

    IF v_profil.role IS NULL OR v_profil.role NOT IN ('acheteur', 'vendeur') THEN
        RAISE EXCEPTION 'Ce compte ne peut pas demander de retrait.';
    END IF;

    IF v_profil.compte_bloque IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'Votre compte est bloqué. Retrait impossible.';
    END IF;

    IF v_profil.type_vendeur NOT IN ('particulier', 'entreprise') THEN
        RAISE EXCEPTION 'Le profil vendeur doit être complété avant tout retrait.';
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
$function$


REVOKE ALL ON FUNCTION public.rocy_demander_retrait(numeric, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rocy_demander_retrait(numeric, text, text) TO authenticated;
