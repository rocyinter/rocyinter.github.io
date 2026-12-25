-- ROCYINTER — validation stricte des données de révision et empreinte de refus complète
CREATE OR REPLACE FUNCTION public.rocy_modifier_produit_multidevise_stock(
  p_id bigint, p_nom text, p_prix numeric, p_devise text, p_categorie text,
  p_ville text, p_livraison text, p_description text, p_photo text, p_photos text[],
  p_etat_produit text, p_mode_disponibilite text, p_quantite_stock integer
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_produit public.produits%ROWTYPE;
  v_id bigint;
  v_revision_id bigint;
  v_devise text := upper(coalesce(p_devise,'XOF'));
  v_importante boolean;
  v_owner uuid := auth.uid();
  v_titre text;
BEGIN
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  IF NULLIF(btrim(p_nom),'') IS NULL OR NULLIF(btrim(p_ville),'') IS NULL THEN
    RAISE EXCEPTION 'Le nom et la ville/pays sont obligatoires.';
  END IF;
  IF p_prix IS NULL OR p_prix<=0 OR p_prix>9999999999999999.99
     OR p_prix<>round(p_prix,2)
     OR (v_devise='XOF' AND p_prix<>trunc(p_prix))
     OR v_devise NOT IN ('XOF','EUR','USD','GBP','NGN','GHS') THEN
    RAISE EXCEPTION 'Prix ou devise invalide.';
  END IF;
  IF p_etat_produit IS NULL OR p_etat_produit NOT IN ('Neuf','Très bon état','Bon état','Satisfaisant') THEN
    RAISE EXCEPTION 'Choisissez un état valide pour le produit.';
  END IF;
  IF p_mode_disponibilite IS NULL OR p_mode_disponibilite NOT IN (
    'disponible_immediatement','fabrication_sur_commande',
    'approvisionnement_apres_commande','precommande'
  ) THEN
    RAISE EXCEPTION 'Choisissez un mode de disponibilité valide.';
  END IF;
  IF p_quantite_stock IS NOT NULL AND p_quantite_stock<0 THEN
    RAISE EXCEPTION 'La quantité en stock ne peut pas être négative.';
  END IF;
  IF p_mode_disponibilite='disponible_immediatement' AND p_quantite_stock IS NULL THEN
    RAISE EXCEPTION 'La quantité est obligatoire pour un article disponible immédiatement.';
  END IF;

  SELECT * INTO v_produit
  FROM public.produits
  WHERE id=p_id AND (vendeur_id=v_owner OR user_id=v_owner)
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable ou accès non autorisé.'; END IF;
  IF v_produit.revision_en_attente THEN
    RAISE EXCEPTION 'Une modification de cette annonce est déjà en cours de vérification. Attendez la décision de l’équipe.';
  END IF;

  v_importante :=
    v_produit.nom IS DISTINCT FROM p_nom
    OR coalesce(v_produit.prix_montant,v_produit.prix::numeric) IS DISTINCT FROM p_prix
    OR upper(coalesce(v_produit.devise_prix,'XOF')) IS DISTINCT FROM v_devise
    OR v_produit.categorie IS DISTINCT FROM p_categorie
    OR v_produit.ville IS DISTINCT FROM p_ville
    OR v_produit.livraison IS DISTINCT FROM p_livraison
    OR v_produit.description IS DISTINCT FROM p_description
    OR v_produit.photo IS DISTINCT FROM p_photo
    OR coalesce(v_produit.photos,ARRAY[]::text[]) IS DISTINCT FROM coalesce(p_photos,ARRAY[]::text[])
    OR v_produit.etat_produit IS DISTINCT FROM p_etat_produit
    OR v_produit.mode_disponibilite IS DISTINCT FROM p_mode_disponibilite;

  IF v_produit.statut IN ('en_ligne','en_pause_quota','suspendue') AND v_importante THEN
    INSERT INTO public.rocy_revisions_annonces(produit_id,vendeur_id,donnees_proposees)
    VALUES (
      p_id,v_owner,
      jsonb_build_object(
        'nom',p_nom,'prix_montant',p_prix,'devise_prix',v_devise,
        'categorie',p_categorie,'ville',p_ville,'livraison',p_livraison,
        'description',p_description,'photo',p_photo,'photos',coalesce(to_jsonb(p_photos),'[]'::jsonb),
        'etat_produit',p_etat_produit,'mode_disponibilite',p_mode_disponibilite,
        'quantite_stock',p_quantite_stock
      )
    )
    RETURNING id INTO v_revision_id;

    IF p_mode_disponibilite=v_produit.mode_disponibilite OR p_quantite_stock IS NOT NULL THEN
      UPDATE public.produits SET quantite_stock=p_quantite_stock WHERE id=p_id;
    END IF;
    UPDATE public.produits SET revision_en_attente=true,revision_en_attente_id=v_revision_id WHERE id=p_id;

    v_titre:=coalesce(nullif(btrim(v_produit.titre),''),v_produit.nom);
    PERFORM public.rocy_notification_creer_interne(
      v_owner,'annonce_modification_en_verification','Modification en cours de vérification',
      'Les changements importants de votre annonce « '||left(v_titre,180)||' » ont été transmis à l’équipe ROCYINTER. La version actuellement publiée reste visible jusqu’à la décision.',
      'produit',NULL,jsonb_build_object('produit_id',p_id,'revision_id',v_revision_id,'statut','en_attente')
    );
    PERFORM public.rocy_enregistrer_trace(
      'info','security_event','vendeur:annonces',
      'Modification importante soumise à validation',
      jsonb_build_object('produit_id',p_id,'revision_id',v_revision_id,'vendeur_id',v_owner),NULL
    );
    RETURN p_id;
  END IF;

  v_id:=public.rocy_modifier_produit_multidevise(
    p_id,p_nom,p_prix,p_devise,p_categorie,p_ville,p_livraison,p_description,p_photo,p_photos
  );
  UPDATE public.produits
     SET etat_produit=p_etat_produit,
         mode_disponibilite=p_mode_disponibilite,
         quantite_stock=p_quantite_stock
   WHERE id=v_id;
  RETURN v_id;
END;
$$;

DO $$
DECLARE
  v_sig regprocedure;
  v_def text;
  v_old text := '''photos'',v_produit.photos,''images'',v_produit.images,''image_urls'',v_produit.image_urls';
  v_new text := '''photos'',v_produit.photos,''images'',v_produit.images,''image_urls'',v_produit.image_urls,''etat_produit'',v_produit.etat_produit,''mode_disponibilite'',v_produit.mode_disponibilite,''quantite_stock'',v_produit.quantite_stock';
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.rocy_admin_refuser_produit(bigint,text)'::regprocedure,
    'public.rocy_vendeur_resoumettre_annonce(bigint)'::regprocedure
  ]
  LOOP
    v_def:=pg_get_functiondef(v_sig);
    v_def:=replace(v_def,v_old,v_new);
    EXECUTE v_def;
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
