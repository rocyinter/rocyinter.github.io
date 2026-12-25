-- Inclure le prix décimal et la devise dans l’empreinte des annonces refusées.
-- Cela permet une vraie correction du prix pour les devises non-XOF même si le prix legacy arrondi ne change pas.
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
        'prix_produit',v_produit.prix_produit,'prix_montant',v_produit.prix_montant,'devise_prix',v_produit.devise_prix,'categorie',v_produit.categorie,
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
      'prix_produit',v_produit.prix_produit,'prix_montant',v_produit.prix_montant,'devise_prix',v_produit.devise_prix,'categorie',v_produit.categorie,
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
