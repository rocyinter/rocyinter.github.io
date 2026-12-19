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

    -- Lors d'une inscription, le profil est créé par le déclencheur
    -- de auth.users. Le déclenchement imbriqué (profondeur >= 2) et
    -- l'existence de l'utilisateur dans auth.users distinguent ce cas
    -- d'un INSERT direct tenté par un client.
    IF v_uid IS NULL THEN
      IF pg_trigger_depth() < 2
         OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = NEW.id) THEN
        RAISE EXCEPTION 'Création de profil non autorisée.';
      END IF;
      v_uid := NEW.id;
    END IF;

    IF NEW.id IS DISTINCT FROM v_uid THEN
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
$function$;

CREATE OR REPLACE FUNCTION public.rocy_creer_profil_apres_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_role text := lower(COALESCE(NULLIF(btrim(v_meta->>'role'), ''), 'acheteur'));
BEGIN
  IF v_role NOT IN ('acheteur', 'vendeur') THEN
    v_role := 'acheteur';
  END IF;

  INSERT INTO public.profils (
    id, nom_complet, nom, email, telephone, role, pays, ville,
    conditions_acceptees, email_verifie, tel_verifie
  )
  VALUES (
    NEW.id,
    NULLIF(left(btrim(COALESCE(v_meta->>'nom_complet', v_meta->>'nom', '')), 200), ''),
    NULLIF(left(btrim(COALESCE(v_meta->>'nom', v_meta->>'nom_complet', '')), 200), ''),
    NEW.email,
    NULLIF(left(btrim(COALESCE(v_meta->>'telephone', '')), 40), ''),
    v_role,
    NULLIF(left(btrim(COALESCE(v_meta->>'pays', '')), 100), ''),
    NULLIF(left(btrim(COALESCE(v_meta->>'ville', '')), 150), ''),
    (v_meta->>'conditions_acceptees' = 'true'),
    false,
    false
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_creer_profil_apres_auth() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS rocy_auth_creer_profil ON auth.users;
CREATE TRIGGER rocy_auth_creer_profil
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.rocy_creer_profil_apres_auth();

DROP POLICY IF EXISTS messages_lecture_participants ON public.messages;
CREATE POLICY messages_lecture_participants
ON public.messages
FOR SELECT
TO authenticated
USING (
  auteur_id = (SELECT auth.uid())
  OR (
    (SELECT auth.jwt())->>'email' IS NOT NULL
    AND lower(COALESCE(auteur_email, '')) = lower((SELECT auth.jwt())->>'email')
  )
  OR destinataire_id = (SELECT auth.uid())::text
  OR vendeur_id = (SELECT auth.uid())::text
);

DROP POLICY IF EXISTS messages_storage_lecture_participants ON storage.objects;
CREATE POLICY messages_storage_lecture_participants
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'messages'
  AND EXISTS (
    SELECT 1
    FROM public.messages m
    WHERE (m.media_url = objects.name OR m.audio_url = objects.name)
      AND (
        m.auteur_id = (SELECT auth.uid())
        OR (
          (SELECT auth.jwt())->>'email' IS NOT NULL
          AND lower(COALESCE(m.auteur_email, '')) = lower((SELECT auth.jwt())->>'email')
        )
        OR m.destinataire_id = (SELECT auth.uid())::text
        OR m.vendeur_id = (SELECT auth.uid())::text
      )
  )
);