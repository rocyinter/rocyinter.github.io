-- ROCYINTER : le téléphone reste vérifiable manuellement, mais n'est pas une condition de retrait.
-- L'adresse email réelle doit être revalidée côté serveur au moment de chaque demande.

DROP TRIGGER IF EXISTS rocy_exiger_verification_tel_retrait
ON public.retraits;

CREATE OR REPLACE FUNCTION public.rocy_synchroniser_email_profil()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed_at timestamptz;
  v_is_real_email boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise.';
  END IF;

  SELECT u.email, u.email_confirmed_at
    INTO v_email, v_confirmed_at
  FROM auth.users u
  WHERE u.id = v_uid;

  IF v_email IS NULL OR v_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Adresse email non confirmée.';
  END IF;

  v_is_real_email := lower(v_email) NOT LIKE '%@rocyinter.bj';

  UPDATE public.profils
  SET email = v_email,
      email_verifie = v_is_real_email,
      email_technique = NOT v_is_real_email
  WHERE id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  RETURN jsonb_build_object(
    'email', v_email,
    'email_verifie', v_is_real_email
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_demander_retrait(
    p_montant numeric,
    p_methode text,
    p_numero text
)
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

    -- Revalider l'adresse directement depuis auth.users au moment du retrait.
    PERFORM public.rocy_synchroniser_email_profil();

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

    IF COALESCE(v_profil.kyc_verifie,false) IS DISTINCT FROM true
       OR v_profil.kyc_statut IS DISTINCT FROM 'verifie' THEN
        RAISE EXCEPTION 'Retrait impossible : vérification KYC non validée.';
    END IF;

    IF COALESCE(v_profil.email_verifie,false) IS DISTINCT FROM true
       OR COALESCE(v_profil.email_technique,false) IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'Retrait impossible : adresse email réelle non vérifiée.';
    END IF;

    -- Aucun contrôle tel_verifie ici : la vérification téléphonique reste facultative.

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

REVOKE ALL ON FUNCTION public.rocy_synchroniser_email_profil() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_synchroniser_email_profil() TO authenticated;

REVOKE ALL ON FUNCTION public.rocy_demander_retrait(numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_demander_retrait(numeric, text, text) TO authenticated;
