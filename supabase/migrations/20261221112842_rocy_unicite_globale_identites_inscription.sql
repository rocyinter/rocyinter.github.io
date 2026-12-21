-- ROCYINTER: unicite globale des identites sur les profils.
-- Le trigger auth.users existant cree le profil dans la meme transaction.
-- La validation sur profils annule donc aussi l'inscription auth en cas de doublon.

CREATE OR REPLACE FUNCTION public.rocy_normaliser_telephone_identite(p_value text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_digits text;
BEGIN
  IF p_value IS NULL OR btrim(p_value) = '' THEN RETURN NULL; END IF;
  v_digits := regexp_replace(p_value, '[^0-9]', '', 'g');
  IF v_digits = '' THEN RETURN NULL; END IF;

  IF left(v_digits, 3) = '229' THEN
    v_digits := substr(v_digits, 4);
    IF length(v_digits) = 8 THEN
      v_digits := '01' || v_digits;
    ELSIF length(v_digits) = 9 AND left(v_digits, 1) = '1' THEN
      v_digits := '0' || v_digits;
    END IF;
    IF length(v_digits) = 10 AND left(v_digits, 2) = '01' THEN
      RETURN '229' || v_digits;
    END IF;
    RETURN '229' || v_digits;
  END IF;

  IF length(v_digits) = 8 THEN RETURN '22901' || v_digits; END IF;
  IF length(v_digits) = 9 AND left(v_digits, 1) = '1' THEN RETURN '2290' || v_digits; END IF;
  IF length(v_digits) = 10 AND left(v_digits, 2) = '01' THEN RETURN '229' || v_digits; END IF;
  RETURN v_digits;
END;
$$;

CREATE OR REPLACE FUNCTION public.rocy_verifier_unicite_identites_profil()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  v_email text := nullif(lower(btrim(coalesce(NEW.email, ''))), '');
  v_email_ent text := nullif(lower(btrim(coalesce(NEW.email_entreprise, ''))), '');
  v_tel text := public.rocy_normaliser_telephone_identite(NEW.telephone);
  v_tel_ent text := public.rocy_normaliser_telephone_identite(NEW.telephone_entreprise);
BEGIN
  -- Un seul verrou transactionnel garantit le controle meme en cas de requetes simultanees.
  PERFORM pg_advisory_xact_lock(82421, 1);

  IF v_email IS NOT NULL AND v_email NOT LIKE '%@rocyinter.bj' AND (
    EXISTS (
      SELECT 1 FROM public.profils p
      WHERE p.id <> NEW.id
        AND (lower(btrim(coalesce(p.email, ''))) = v_email
          OR lower(btrim(coalesce(p.email_entreprise, ''))) = v_email)
    )
    OR EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id <> NEW.id
        AND lower(btrim(coalesce(u.raw_user_meta_data->>'email_entreprise', ''))) = v_email
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23505',
      MESSAGE = 'ROCY_IDENTITE_DEJA_UTILISEE: email deja associe a un compte.';
  END IF;

  IF v_email_ent IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.profils p
      WHERE p.id <> NEW.id
        AND (lower(btrim(coalesce(p.email, ''))) = v_email_ent
          OR lower(btrim(coalesce(p.email_entreprise, ''))) = v_email_ent)
    )
    OR EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id <> NEW.id
        AND lower(btrim(coalesce(u.email, ''))) = v_email_ent
    )
    OR EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id <> NEW.id
        AND lower(btrim(coalesce(u.raw_user_meta_data->>'email_entreprise', ''))) = v_email_ent
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23505',
      MESSAGE = 'ROCY_IDENTITE_DEJA_UTILISEE: email professionnel deja associe a un compte.';
  END IF;

  IF v_tel IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.profils p
      WHERE p.id <> NEW.id
        AND (public.rocy_normaliser_telephone_identite(p.telephone) = v_tel
          OR public.rocy_normaliser_telephone_identite(p.telephone_entreprise) = v_tel)
    )
    OR EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id <> NEW.id
        AND (public.rocy_normaliser_telephone_identite(u.phone) = v_tel
          OR public.rocy_normaliser_telephone_identite(u.raw_user_meta_data->>'telephone') = v_tel
          OR public.rocy_normaliser_telephone_identite(u.raw_user_meta_data->>'telephone_entreprise') = v_tel)
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23505',
      MESSAGE = 'ROCY_IDENTITE_DEJA_UTILISEE: telephone deja associe a un compte.';
  END IF;

  IF v_tel_ent IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.profils p
      WHERE p.id <> NEW.id
        AND (public.rocy_normaliser_telephone_identite(p.telephone) = v_tel_ent
          OR public.rocy_normaliser_telephone_identite(p.telephone_entreprise) = v_tel_ent)
    )
    OR EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id <> NEW.id
        AND (public.rocy_normaliser_telephone_identite(u.phone) = v_tel_ent
          OR public.rocy_normaliser_telephone_identite(u.raw_user_meta_data->>'telephone') = v_tel_ent
          OR public.rocy_normaliser_telephone_identite(u.raw_user_meta_data->>'telephone_entreprise') = v_tel_ent)
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23505',
      MESSAGE = 'ROCY_IDENTITE_DEJA_UTILISEE: telephone professionnel deja associe a un compte.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS rocy_profils_email_lower_uidx
  ON public.profils (lower(btrim(email)))
  WHERE email IS NOT NULL AND coalesce(email_technique, false) = false;

CREATE UNIQUE INDEX IF NOT EXISTS rocy_profils_email_entreprise_lower_uidx
  ON public.profils (lower(btrim(email_entreprise)))
  WHERE email_entreprise IS NOT NULL AND btrim(email_entreprise) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS rocy_profils_telephone_normalise_uidx
  ON public.profils (public.rocy_normaliser_telephone_identite(telephone))
  WHERE telephone IS NOT NULL AND public.rocy_normaliser_telephone_identite(telephone) IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS rocy_profils_telephone_entreprise_normalise_uidx
  ON public.profils (public.rocy_normaliser_telephone_identite(telephone_entreprise))
  WHERE telephone_entreprise IS NOT NULL AND public.rocy_normaliser_telephone_identite(telephone_entreprise) IS NOT NULL;

DROP TRIGGER IF EXISTS rocy_verifier_unicite_identites_profil ON public.profils;
CREATE TRIGGER rocy_verifier_unicite_identites_profil
BEFORE INSERT OR UPDATE OF email, telephone, email_entreprise, telephone_entreprise
ON public.profils
FOR EACH ROW
EXECUTE FUNCTION public.rocy_verifier_unicite_identites_profil();

COMMENT ON FUNCTION public.rocy_normaliser_telephone_identite(text)
IS 'Normalise les numeros ROCYINTER pour les controles anti-doublons.';
