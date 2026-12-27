CREATE OR REPLACE FUNCTION public.rocy_creer_profil_apres_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_type text := lower(COALESCE(NULLIF(btrim(v_meta->>'type_vendeur'), ''), 'particulier'));
  v_role text := 'vendeur';
BEGIN
  IF v_type NOT IN ('particulier', 'entreprise') THEN
    v_type := 'particulier';
  END IF;

  IF v_type = 'entreprise' AND (
    NULLIF(btrim(v_meta->>'nom_entreprise'), '') IS NULL OR
    NULLIF(btrim(v_meta->>'pays_entreprise'), '') IS NULL OR
    NULLIF(btrim(v_meta->>'ville_entreprise'), '') IS NULL OR
    NULLIF(btrim(v_meta->>'telephone_entreprise'), '') IS NULL OR
    (v_meta->>'telephone_entreprise') !~ '^\+?[0-9 ()-]{8,20}$' OR
    NULLIF(btrim(v_meta->>'email_entreprise'), '') IS NULL OR
    (v_meta->>'email_entreprise') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' OR
    NULLIF(btrim(v_meta->>'ifu_entreprise'), '') IS NULL OR
    NULLIF(btrim(v_meta->>'rccm_entreprise'), '') IS NULL OR
    NULLIF(btrim(v_meta->>'gerant_prenom'), '') IS NULL OR
    NULLIF(btrim(v_meta->>'gerant_nom'), '') IS NULL OR
    NULLIF(btrim(v_meta->>'adresse_entreprise'), '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Les informations obligatoires de l’entreprise sont incomplètes ou invalides.';
  END IF;

  INSERT INTO public.profils (
    id, nom_complet, nom, email, telephone, role, pays, ville,
    conditions_acceptees, email_verifie, tel_verifie, type_vendeur,
    nom_entreprise, pays_entreprise, ville_entreprise,
    telephone_entreprise, email_entreprise, ifu_entreprise,
    rccm_entreprise, gerant_prenom, gerant_nom, adresse_entreprise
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
    false,
    v_type,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'nom_entreprise'), 200), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'pays_entreprise'), 100), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'ville_entreprise'), 150), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'telephone_entreprise'), 40), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'email_entreprise'), 254), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'ifu_entreprise'), 80), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'rccm_entreprise'), 80), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'gerant_prenom'), 100), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'gerant_nom'), 100), '') END,
    CASE WHEN v_type = 'entreprise' THEN NULLIF(left(btrim(v_meta->>'adresse_entreprise'), 250), '') END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_creer_profil_apres_auth() FROM PUBLIC, anon, authenticated;
