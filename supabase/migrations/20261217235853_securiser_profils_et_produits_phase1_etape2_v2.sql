
CREATE OR REPLACE FUNCTION public.rocy_securiser_creation_profil()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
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
$function$;

DROP TRIGGER IF EXISTS trigger_rocy_securiser_creation_profil ON public.profils;
CREATE TRIGGER trigger_rocy_securiser_creation_profil
BEFORE INSERT OR UPDATE ON public.profils
FOR EACH ROW EXECUTE FUNCTION public.rocy_securiser_creation_profil();

DROP POLICY IF EXISTS "User crée son profil" ON public.profils;
CREATE POLICY "User crée son profil" ON public.profils
FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

REVOKE INSERT ON TABLE public.profils FROM authenticated;
GRANT INSERT (role) ON TABLE public.profils TO authenticated;

DROP POLICY IF EXISTS produits_lecture_publique ON public.produits;
CREATE POLICY produits_lecture_publique_anon ON public.produits
FOR SELECT TO anon USING (statut = 'en_ligne');
CREATE POLICY produits_lecture_authentifiee ON public.produits
FOR SELECT TO authenticated
USING (
  statut = 'en_ligne'
  OR vendeur_id = auth.uid()
  OR user_id = auth.uid()
  OR public.rocy_a_permission('produits.lire')
);

DROP POLICY IF EXISTS produits_creation_proprietaire ON public.produits;
DROP POLICY IF EXISTS produits_modification_proprietaire ON public.produits;

REVOKE INSERT, UPDATE, SELECT ON TABLE public.produits FROM anon, authenticated;
GRANT SELECT (
  id, nom, titre, prix, prix_produit, categorie, ville, livraison,
  description, photo, photo_url, image, image_url, photos, images,
  photo_vendeur, nom_vendeur, stock, vues, created_at, date_creation,
  statut, boost, booster, est_booste, is_boosted, boost_actif,
  boost_fin, boost_debut, statut_vendeur, abonnement, vendeur_id
) ON TABLE public.produits TO anon, authenticated;

ALTER FUNCTION public.rocy_publier_produit(text,bigint,text,text,text,text,text)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.rocy_modifier_produit(bigint,text,bigint,text,text,text,text,text)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.rocy_admin_lister_produits_autorises()
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.rocy_acheteur_creer_commande(bigint,text,integer)
  SET search_path = pg_catalog, public, pg_temp;

DO $block$
DECLARE
  v_def text;
  v_old text := '    WHERE id = p_produit_id;';
  v_new text := '    WHERE id = p_produit_id AND statut = ''en_ligne'';';
BEGIN
  SELECT pg_get_functiondef(
    'public.rocy_acheteur_creer_commande(bigint,text,integer)'::regprocedure
  ) INTO v_def;

  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'Modification annulée : clause produit de rocy_acheteur_creer_commande non reconnue.';
  END IF;

  EXECUTE replace(v_def, v_old, v_new);
END;
$block$;
