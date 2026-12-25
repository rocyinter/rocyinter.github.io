-- ROCYINTER — Modération obligatoire des annonces avant publication
-- Nouvelle règle : toute création et toute resoumission attend une décision humaine.
-- Les annonces déjà en ligne restent en ligne ; les commandes et paiements existants ne sont pas modifiés.

CREATE OR REPLACE FUNCTION public.rocy_moderation_preparer_nouvelle_annonce()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := COALESCE(NEW.vendeur_id, NEW.user_id);
  v_role text;
  v_count integer;
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Une annonce doit avoir un vendeur identifié.';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM v_owner THEN
    RAISE EXCEPTION 'Vous ne pouvez pas publier une annonce pour un autre compte.';
  END IF;

  SELECT p.role INTO v_role
  FROM public.profils p
  WHERE p.id = v_owner;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil vendeur introuvable.';
  END IF;

  IF COALESCE(v_role, '') <> 'admin'
     AND NOT COALESCE(public.rocy_pro_est_actif(v_owner), false) THEN
    SELECT count(*)::integer INTO v_count
    FROM public.produits p
    WHERE (p.vendeur_id = v_owner OR p.user_id = v_owner)
      AND p.statut IN ('en_ligne', 'en_attente_validation');
    IF v_count >= 5 THEN
      RAISE EXCEPTION 'Limite gratuite atteinte : 5 annonces en ligne ou en cours de vérification.';
    END IF;
  END IF;

  NEW.statut := 'en_attente_validation';
  NEW.en_ligne := false;
  NEW.motif_refus := NULL;
  NEW.refuse_par := NULL;
  NEW.refuse_le := NULL;
  NEW.empreinte_refus := NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS zzz_rocy_moderation_preparer_nouvelle_annonce ON public.produits;
CREATE TRIGGER zzz_rocy_moderation_preparer_nouvelle_annonce
BEFORE INSERT ON public.produits
FOR EACH ROW EXECUTE FUNCTION public.rocy_moderation_preparer_nouvelle_annonce();

CREATE OR REPLACE FUNCTION public.rocy_moderation_notifier_soumission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := COALESCE(NEW.vendeur_id, NEW.user_id);
BEGIN
  IF v_owner IS NOT NULL THEN
    PERFORM public.rocy_notification_creer_interne(
      v_owner,
      'annonce_en_verification',
      'Annonce reçue pour vérification',
      'Votre annonce a bien été reçue. Elle est en cours de vérification par l’équipe ROCYINTER et sera visible dans le catalogue après validation.',
      'produit',
      NULL,
      jsonb_build_object('produit_id', NEW.id, 'statut', 'en_attente_validation')
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rocy_moderation_notifier_soumission ON public.produits;
CREATE TRIGGER trg_rocy_moderation_notifier_soumission
AFTER INSERT ON public.produits
FOR EACH ROW EXECUTE FUNCTION public.rocy_moderation_notifier_soumission();

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_annonces_multidevise()
RETURNS TABLE(
  id bigint, nom text, titre text, prix bigint, prix_produit numeric,
  prix_montant numeric, devise_prix text, ville text, categorie text,
  description text, photo text, photo_url text, photos text[], statut text,
  motif_refus text, vendeur_nom text, nom_vendeur text, created_at timestamptz,
  motif_suspension text, nom_entreprise text, type_vendeur text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR EXISTS (
      SELECT 1 FROM public.rocy_collaborateurs c
      JOIN public.profils pr ON pr.id=c.user_id
      WHERE c.user_id=v_uid AND c.actif IS TRUE
        AND COALESCE(pr.compte_bloque,false)=false
    )
  ) THEN RAISE EXCEPTION 'Accès réservé aux administrateurs et collaborateurs actifs.'; END IF;
  RETURN QUERY
  SELECT p.id,p.nom,p.titre,p.prix,p.prix_produit,p.prix_montant,p.devise_prix,
         p.ville,p.categorie,p.description,p.photo,p.photo_url,p.photos,p.statut,
         p.motif_refus,p.vendeur_nom,p.nom_vendeur,p.created_at,p.motif_suspension,
         p.nom_entreprise,p.type_vendeur
  FROM public.produits p
  WHERE p.statut IN ('en_attente_validation','en_ligne','refusee','suspendue')
  ORDER BY CASE WHEN p.statut='en_attente_validation' THEN 0 ELSE 1 END,
           p.created_at DESC NULLS LAST
  LIMIT 500;
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_admin_lister_annonces_multidevise() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_annonces_multidevise() TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_admin_valider_produit(p_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_produit public.produits%ROWTYPE;
  v_owner uuid;
  v_titre text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR EXISTS (
      SELECT 1 FROM public.rocy_collaborateurs c
      JOIN public.profils pr ON pr.id=c.user_id
      WHERE c.user_id=auth.uid() AND c.actif IS TRUE
        AND COALESCE(pr.compte_bloque,false)=false
    )
  ) THEN RAISE EXCEPTION 'Action réservée aux collaborateurs actifs.'; END IF;

  SELECT p.* INTO v_produit
  FROM public.produits p WHERE p.id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable.'; END IF;
  IF v_produit.statut <> 'en_attente_validation' THEN
    RAISE EXCEPTION 'Seule une annonce en attente de validation peut être approuvée.';
  END IF;

  v_owner := COALESCE(v_produit.vendeur_id,v_produit.user_id);
  UPDATE public.produits
  SET statut='en_ligne', en_ligne=true,
      motif_refus=NULL, refuse_par=NULL, refuse_le=NULL, empreinte_refus=NULL
  WHERE id=p_id AND statut='en_attente_validation';
  IF NOT FOUND THEN RAISE EXCEPTION 'Le statut de l’annonce a changé. Actualisez la liste.'; END IF;

  v_titre := COALESCE(NULLIF(btrim(v_produit.titre),''),v_produit.nom);
  PERFORM public.rocy_enregistrer_trace(
    'info','security_event','admin:annonces','Annonce validée et publiée',
    jsonb_build_object('produit_id',p_id,'titre',v_titre,'vendeur_id',v_owner,
      'statut_avant','en_attente_validation','statut_apres','en_ligne'),NULL
  );
  IF v_owner IS NOT NULL THEN
    PERFORM public.rocy_notification_creer_interne(
      v_owner,'annonce_validee','Annonce validée',
      'Bonne nouvelle ! Votre annonce « '||left(v_titre,180)||' » a été validée par l’équipe ROCYINTER. Elle est maintenant visible dans le catalogue.',
      'produit',NULL,jsonb_build_object('produit_id',p_id,'statut','en_ligne')
    );
  END IF;
  RETURN jsonb_build_object('success',true,'produit_id',p_id,'statut','en_ligne');
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_admin_valider_produit(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_valider_produit(bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_admin_refuser_produit(p_id bigint,p_motif text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_produit public.produits%ROWTYPE;
  v_motif text := NULLIF(btrim(p_motif),'');
  v_owner uuid;
  v_titre text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR EXISTS (
      SELECT 1 FROM public.rocy_collaborateurs c
      JOIN public.profils pr ON pr.id=c.user_id
      WHERE c.user_id=auth.uid() AND c.actif IS TRUE
        AND COALESCE(pr.compte_bloque,false)=false
    )
  ) THEN RAISE EXCEPTION 'Action réservée aux collaborateurs actifs.'; END IF;
  IF p_id IS NULL THEN RAISE EXCEPTION 'Identifiant de l’annonce obligatoire.'; END IF;
  IF v_motif IS NULL OR char_length(v_motif) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Le motif du refus doit contenir entre 10 et 1000 caractères.';
  END IF;

  SELECT p.* INTO v_produit FROM public.produits p WHERE p.id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable.'; END IF;
  IF v_produit.statut NOT IN ('en_attente_validation','en_ligne') THEN
    RAISE EXCEPTION 'Seule une annonce en attente ou en ligne peut être refusée.';
  END IF;
  v_owner := COALESCE(v_produit.vendeur_id,v_produit.user_id);
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Annonce sans propriétaire identifié : refus automatique impossible.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.commandes c WHERE c.produit_id=p_id) THEN
    RAISE EXCEPTION 'Cette annonce est liée à une commande. Vérification administrative nécessaire.';
  END IF;

  v_owner := COALESCE(v_produit.vendeur_id,v_produit.user_id);
  v_titre := COALESCE(NULLIF(btrim(v_produit.titre),''),v_produit.nom);
  UPDATE public.produits p
  SET statut='refusee', en_ligne=false, motif_refus=v_motif,
      refuse_par=auth.uid(), refuse_le=now(),
      empreinte_refus=md5(jsonb_build_object(
        'nom',v_produit.nom,'titre',v_produit.titre,'prix',v_produit.prix,
        'prix_produit',v_produit.prix_produit,'categorie',v_produit.categorie,
        'ville',v_produit.ville,'livraison',v_produit.livraison,
        'description',v_produit.description,'photo',v_produit.photo,
        'photo_url',v_produit.photo_url,'image',v_produit.image,
        'photos',v_produit.photos,'images',v_produit.images,'image_urls',v_produit.image_urls
      )::text)
  WHERE p.id=p_id AND p.statut IN ('en_attente_validation','en_ligne');
  IF NOT FOUND THEN RAISE EXCEPTION 'Le statut de l’annonce a changé. Actualisez la liste.'; END IF;

  PERFORM public.rocy_enregistrer_trace(
    'warning','security_event','admin:annonces','Annonce refusée après vérification',
    jsonb_build_object('produit_id',p_id,'titre',v_titre,'vendeur_id',v_owner,
      'statut_avant',v_produit.statut,'statut_apres','refusee','motif_refus',v_motif),NULL
  );
  IF v_owner IS NOT NULL THEN
    PERFORM public.rocy_notification_creer_interne(
      v_owner,'annonce_refusee','Annonce à corriger',
      'Votre annonce « '||left(v_titre,180)||' » n’a pas été validée. Motif : '||v_motif||
      ' Vous pouvez la corriger puis la soumettre à nouveau pour vérification.',
      'produit',NULL,jsonb_build_object('produit_id',p_id,'statut','refusee','motif_refus',v_motif)
    );
  END IF;
  RETURN jsonb_build_object('success',true,'produit_id',p_id,'statut','refusee','refuse_le',now());
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_admin_refuser_produit(bigint,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_refuser_produit(bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_vendeur_resoumettre_annonce(p_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_pro boolean := false;
  v_nombre integer := 0;
  v_produit public.produits%ROWTYPE;
  v_titre text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  IF public.rocy_compte_est_bloque() THEN RAISE EXCEPTION 'Compte bloqué.'; END IF;
  SELECT p.role INTO v_role FROM public.profils p WHERE p.id=v_uid FOR UPDATE;
  IF NOT FOUND OR COALESCE(v_role,'') NOT IN ('vendeur','admin') THEN
    RAISE EXCEPTION 'Action réservée au vendeur propriétaire.';
  END IF;
  SELECT p.* INTO v_produit FROM public.produits p
  WHERE p.id=p_id AND (p.vendeur_id=v_uid OR p.user_id=v_uid) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable ou accès non autorisé.'; END IF;
  IF v_produit.statut <> 'refusee' THEN
    RAISE EXCEPTION 'Seule une annonce refusée peut être soumise à nouveau.';
  END IF;
  IF NULLIF(btrim(v_produit.nom),'') IS NULL OR v_produit.prix IS NULL
     OR v_produit.prix<=0 OR NULLIF(btrim(v_produit.ville),'') IS NULL THEN
    RAISE EXCEPTION 'Complétez le nom, le prix et la ville avant de soumettre à nouveau.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.commandes c WHERE c.produit_id=p_id) THEN
    RAISE EXCEPTION 'Cette annonce est liée à une commande et ne peut pas être resoumise automatiquement.';
  END IF;
  IF v_produit.empreinte_refus IS NULL OR v_produit.empreinte_refus IS NOT DISTINCT FROM md5(
    jsonb_build_object(
      'nom',v_produit.nom,'titre',v_produit.titre,'prix',v_produit.prix,
      'prix_produit',v_produit.prix_produit,'categorie',v_produit.categorie,
      'ville',v_produit.ville,'livraison',v_produit.livraison,
      'description',v_produit.description,'photo',v_produit.photo,
      'photo_url',v_produit.photo_url,'image',v_produit.image,
      'photos',v_produit.photos,'images',v_produit.images,'image_urls',v_produit.image_urls
    )::text
  ) THEN
    RAISE EXCEPTION 'Corrigez au moins un champ de l’annonce avant de la soumettre à nouveau.';
  END IF;

  v_pro := public.rocy_pro_est_actif(v_uid);
  IF NOT COALESCE(v_pro,false) AND COALESCE(v_role,'') <> 'admin' THEN
    SELECT count(*)::integer INTO v_nombre FROM public.produits p
    WHERE p.statut IN ('en_ligne','en_attente_validation')
      AND p.id<>p_id AND (p.vendeur_id=v_uid OR p.user_id=v_uid);
    IF v_nombre>=5 THEN
      RAISE EXCEPTION 'Limite gratuite atteinte : retirez une annonce ou passez PRO avant de soumettre à nouveau.';
    END IF;
  END IF;

  v_titre := COALESCE(NULLIF(btrim(v_produit.titre),''),v_produit.nom);
  UPDATE public.produits p
  SET statut='en_attente_validation',en_ligne=false,
      motif_refus=NULL,refuse_par=NULL,refuse_le=NULL,empreinte_refus=NULL
  WHERE p.id=p_id AND (p.vendeur_id=v_uid OR p.user_id=v_uid);
  IF NOT FOUND THEN RAISE EXCEPTION 'La resoumission n’a pas pu être enregistrée.'; END IF;

  PERFORM public.rocy_notification_creer_interne(
    v_uid,'annonce_resoumise','Annonce soumise à nouveau',
    'Votre annonce « '||left(v_titre,180)||' » a été corrigée et transmise à l’équipe ROCYINTER pour une nouvelle vérification.',
    'produit',NULL,jsonb_build_object('produit_id',p_id,'statut','en_attente_validation')
  );
  RETURN jsonb_build_object('success',true,'produit_id',p_id,'statut','en_attente_validation');
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_vendeur_resoumettre_annonce(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_resoumettre_annonce(bigint) TO authenticated;

REVOKE ALL ON FUNCTION public.rocy_moderation_preparer_nouvelle_annonce() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rocy_moderation_notifier_soumission() FROM PUBLIC, anon, authenticated;
