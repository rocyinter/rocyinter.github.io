-- ROCYINTER: gestion complète des annonces après publication et identité vendeur fiable.
ALTER TABLE public.produits
  ADD COLUMN IF NOT EXISTS motif_suspension text,
  ADD COLUMN IF NOT EXISTS suspendu_par uuid,
  ADD COLUMN IF NOT EXISTS suspendu_le timestamptz,
  ADD COLUMN IF NOT EXISTS reactive_par uuid,
  ADD COLUMN IF NOT EXISTS reactive_le timestamptz;

ALTER TABLE public.produits
  ADD CONSTRAINT produits_motif_suspension_longueur_check
  CHECK (motif_suspension IS NULL OR char_length(btrim(motif_suspension)) BETWEEN 10 AND 1000);

CREATE OR REPLACE FUNCTION public.rocy_sync_nom_vendeur_produit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_nom text;
  v_nom_complet text;
  v_nom_entreprise text;
  v_type text;
BEGIN
  IF NEW.vendeur_id IS NULL AND NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT NULLIF(btrim(p.nom_complet), ''),
         NULLIF(btrim(p.nom), ''),
         NULLIF(btrim(p.nom_entreprise), ''),
         p.type_vendeur
  INTO v_nom_complet, v_nom, v_nom_entreprise, v_type
  FROM public.profils p
  WHERE p.id = COALESCE(NEW.vendeur_id, NEW.user_id);

  IF FOUND THEN
    NEW.type_vendeur := CASE WHEN v_type = 'entreprise' THEN 'entreprise' ELSE 'particulier' END;
    NEW.nom_entreprise := CASE WHEN NEW.type_vendeur = 'entreprise' THEN v_nom_entreprise ELSE NULL END;
    NEW.nom_vendeur := CASE
      WHEN NEW.type_vendeur = 'entreprise' THEN v_nom_entreprise
      ELSE COALESCE(v_nom_complet, v_nom, NULLIF(btrim(NEW.nom_vendeur), ''), NULLIF(btrim(NEW.vendeur_nom), ''))
    END;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rocy_sync_nom_vendeur_produit ON public.produits;
CREATE TRIGGER rocy_sync_nom_vendeur_produit
BEFORE INSERT OR UPDATE OF vendeur_id, user_id, nom_vendeur, nom_entreprise, type_vendeur
ON public.produits
FOR EACH ROW
EXECUTE FUNCTION public.rocy_sync_nom_vendeur_produit();

CREATE OR REPLACE FUNCTION public.rocy_sync_nom_vendeur_depuis_profil()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_type text;
  v_nom_public text;
BEGIN
  v_type := CASE WHEN NEW.type_vendeur = 'entreprise' THEN 'entreprise' ELSE 'particulier' END;
  v_nom_public := CASE
    WHEN v_type = 'entreprise' THEN NULLIF(btrim(NEW.nom_entreprise), '')
    ELSE COALESCE(NULLIF(btrim(NEW.nom_complet), ''), NULLIF(btrim(NEW.nom), ''))
  END;

  UPDATE public.produits p
  SET type_vendeur = v_type,
      nom_entreprise = CASE WHEN v_type = 'entreprise' THEN NULLIF(btrim(NEW.nom_entreprise), '') ELSE NULL END,
      nom_vendeur = v_nom_public
  WHERE p.vendeur_id = NEW.id OR p.user_id = NEW.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rocy_sync_nom_vendeur_depuis_profil ON public.profils;
CREATE TRIGGER rocy_sync_nom_vendeur_depuis_profil
AFTER UPDATE OF nom_complet, nom, nom_entreprise, type_vendeur
ON public.profils
FOR EACH ROW
WHEN (
  OLD.nom_complet IS DISTINCT FROM NEW.nom_complet OR
  OLD.nom IS DISTINCT FROM NEW.nom OR
  OLD.nom_entreprise IS DISTINCT FROM NEW.nom_entreprise OR
  OLD.type_vendeur IS DISTINCT FROM NEW.type_vendeur
)
EXECUTE FUNCTION public.rocy_sync_nom_vendeur_depuis_profil();

UPDATE public.produits p
SET type_vendeur = CASE WHEN pr.type_vendeur = 'entreprise' THEN 'entreprise' ELSE 'particulier' END,
    nom_entreprise = CASE WHEN pr.type_vendeur = 'entreprise' THEN NULLIF(btrim(pr.nom_entreprise), '') ELSE NULL END,
    nom_vendeur = CASE
      WHEN pr.type_vendeur = 'entreprise' THEN NULLIF(btrim(pr.nom_entreprise), '')
      ELSE COALESCE(NULLIF(btrim(pr.nom_complet), ''), NULLIF(btrim(pr.nom), ''))
    END
FROM public.profils pr
WHERE pr.id = COALESCE(p.vendeur_id, p.user_id)
  AND (
    p.nom_vendeur IS DISTINCT FROM CASE
      WHEN pr.type_vendeur = 'entreprise' THEN NULLIF(btrim(pr.nom_entreprise), '')
      ELSE COALESCE(NULLIF(btrim(pr.nom_complet), ''), NULLIF(btrim(pr.nom), ''))
    END
    OR p.nom_entreprise IS DISTINCT FROM CASE WHEN pr.type_vendeur = 'entreprise' THEN NULLIF(btrim(pr.nom_entreprise), '') ELSE NULL END
    OR p.type_vendeur IS DISTINCT FROM CASE WHEN pr.type_vendeur = 'entreprise' THEN 'entreprise' ELSE 'particulier' END
  );

DROP FUNCTION IF EXISTS public.rocy_admin_lister_annonces_a_verifier();
CREATE FUNCTION public.rocy_admin_lister_annonces_a_verifier()
RETURNS TABLE(
  id bigint, nom text, titre text, prix bigint, prix_produit numeric, ville text,
  categorie text, description text, photo text, photo_url text, photos text[],
  statut text, motif_refus text, vendeur_nom text, nom_vendeur text,
  created_at timestamptz, motif_suspension text, nom_entreprise text, type_vendeur text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean, false)
    OR EXISTS (
      SELECT 1 FROM public.rocy_collaborateurs c
      JOIN public.profils pr ON pr.id = c.user_id
      WHERE c.user_id = v_uid
        AND c.actif IS TRUE
        AND COALESCE(pr.compte_bloque, false) = false
    )
  ) THEN RAISE EXCEPTION 'Accès réservé aux administrateurs et collaborateurs actifs.'; END IF;

  RETURN QUERY
  SELECT p.id, p.nom, p.titre, p.prix, p.prix_produit, p.ville,
         p.categorie, p.description, p.photo, p.photo_url, p.photos,
         p.statut, p.motif_refus, p.vendeur_nom, p.nom_vendeur,
         p.created_at, p.motif_suspension, p.nom_entreprise, p.type_vendeur
  FROM public.produits p
  WHERE p.statut IN ('en_ligne', 'refusee', 'suspendue')
  ORDER BY p.created_at DESC NULLS LAST
  LIMIT 500;
END;
$$;

REVOKE ALL ON FUNCTION public.rocy_admin_lister_annonces_a_verifier() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_annonces_a_verifier() TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_admin_suspendre_produit(p_id bigint, p_motif text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_produit public.produits%ROWTYPE;
  v_motif text := NULLIF(btrim(p_motif), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean, false)
    OR EXISTS (
      SELECT 1 FROM public.rocy_collaborateurs c
      JOIN public.profils pr ON pr.id = c.user_id
      WHERE c.user_id = auth.uid()
        AND c.actif IS TRUE
        AND COALESCE(pr.compte_bloque, false) = false
    )
  ) THEN RAISE EXCEPTION 'Action réservée aux administrateurs et collaborateurs actifs.'; END IF;
  IF p_id IS NULL THEN RAISE EXCEPTION 'Identifiant de l’annonce obligatoire.'; END IF;
  IF v_motif IS NULL OR char_length(v_motif) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Le motif doit contenir entre 10 et 1000 caractères.';
  END IF;

  SELECT p.* INTO v_produit FROM public.produits p WHERE p.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable.'; END IF;
  IF v_produit.statut IS DISTINCT FROM 'en_ligne' THEN
    RAISE EXCEPTION 'Seule une annonce en ligne peut être suspendue.';
  END IF;
  IF COALESCE(v_produit.vendeur_id, v_produit.user_id) IS NULL THEN
    RAISE EXCEPTION 'Annonce sans propriétaire identifié.';
  END IF;

  UPDATE public.produits
  SET statut = 'suspendue', motif_suspension = v_motif,
      suspendu_par = auth.uid(), suspendu_le = pg_catalog.now(),
      reactive_par = NULL, reactive_le = NULL
  WHERE id = p_id AND statut = 'en_ligne';
  IF NOT FOUND THEN RAISE EXCEPTION 'Le statut de l’annonce a changé. Rechargez la page.'; END IF;

  PERFORM public.rocy_enregistrer_trace(
    'warning','security_event','admin:annonces','Annonce suspendue après publication',
    pg_catalog.jsonb_build_object(
      'produit_id',p_id,'statut_avant','en_ligne','statut_apres','suspendue',
      'motif_suspension',v_motif,'vendeur_id',COALESCE(v_produit.vendeur_id,v_produit.user_id)
    ),NULL
  );
  RETURN pg_catalog.jsonb_build_object('success',true,'produit_id',p_id,'statut','suspendue');
END;
$$;

REVOKE ALL ON FUNCTION public.rocy_admin_suspendre_produit(bigint,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_suspendre_produit(bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_admin_reactiver_produit(p_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_produit public.produits%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean, false)
    OR EXISTS (
      SELECT 1 FROM public.rocy_collaborateurs c
      JOIN public.profils pr ON pr.id = c.user_id
      WHERE c.user_id = auth.uid()
        AND c.actif IS TRUE
        AND COALESCE(pr.compte_bloque, false) = false
    )
  ) THEN RAISE EXCEPTION 'Action réservée aux administrateurs et collaborateurs actifs.'; END IF;
  IF p_id IS NULL THEN RAISE EXCEPTION 'Identifiant de l’annonce obligatoire.'; END IF;

  SELECT p.* INTO v_produit FROM public.produits p WHERE p.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable.'; END IF;
  IF v_produit.statut IS DISTINCT FROM 'suspendue' THEN
    RAISE EXCEPTION 'Seule une annonce suspendue peut être réactivée.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.profils pr
    WHERE pr.id = COALESCE(v_produit.vendeur_id,v_produit.user_id)
      AND COALESCE(pr.compte_bloque,false) = true
  ) THEN RAISE EXCEPTION 'Le compte du vendeur est bloqué. Réactivation impossible.'; END IF;

  UPDATE public.produits
  SET statut = 'en_ligne', reactive_par = auth.uid(), reactive_le = pg_catalog.now()
  WHERE id = p_id AND statut = 'suspendue';
  IF NOT FOUND THEN RAISE EXCEPTION 'Le statut de l’annonce a changé. Rechargez la page.'; END IF;

  PERFORM public.rocy_enregistrer_trace(
    'info','security_event','admin:annonces','Annonce réactivée après contrôle',
    pg_catalog.jsonb_build_object(
      'produit_id',p_id,'statut_avant','suspendue','statut_apres','en_ligne',
      'suspension_initiale',v_produit.suspendu_le
    ),NULL
  );
  RETURN pg_catalog.jsonb_build_object('success',true,'produit_id',p_id,'statut','en_ligne');
END;
$$;

REVOKE ALL ON FUNCTION public.rocy_admin_reactiver_produit(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_reactiver_produit(bigint) TO authenticated;

COMMENT ON FUNCTION public.rocy_admin_suspendre_produit(bigint,text) IS
  'Suspend une annonce en ligne après publication, avec motif obligatoire, pour tout collaborateur actif ou administrateur principal.';
COMMENT ON FUNCTION public.rocy_admin_reactiver_produit(bigint) IS
  'Réactive une annonce suspendue après contrôle, sauf si le compte vendeur est bloqué.';
