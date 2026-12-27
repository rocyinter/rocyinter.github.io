-- ROCYINTER — compte unique : permissions administratives explicites et crédit vendeur
-- Migration additive : ne touche à aucun solde, retrait, paiement ou commande existante.

CREATE OR REPLACE FUNCTION public.rocy_configuration_permissions_collaborateur()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
SELECT jsonb_build_object(
 'permissions_autorisees',jsonb_build_array(
  'produits.lire','produits.valider','produits.refuser','produits.signaler','avis.lire',
  'commandes.lire','commandes.modifier','livraisons.lire','livraisons.modifier',
  'paiements.lire','commissions.lire','fonds.lire','retraits.lire','retraits.modifier',
  'retraits.refuser','retraits.declarer_paiement_manuel','retraits.preuves.lire',
  'remboursements.traiter','journal_financier.lire','messages.lire','messages.repondre',
  'reclamations.lire','reclamations.traiter','litiges.lire','litiges.traiter','litiges.instruire',
  'avantages.lire','avantages.attribuer','paiements.verifier','kyc.gerer','telephones.verifier',
  'gestion_publicites'
 ),
 'permissions_par_role',jsonb_build_object(
  'gestionnaire_annonces',jsonb_build_object(
   'produits.lire',true,'produits.valider',true,'produits.refuser',true,'produits.signaler',true
  ),
  'gestionnaire_commandes',jsonb_build_object(
   'commandes.lire',true,'commandes.modifier',true,'livraisons.lire',true,'livraisons.modifier',true
  ),
  'gestionnaire_financier',jsonb_build_object(
   'paiements.lire',true,'commissions.lire',true,'fonds.lire',true,'retraits.lire',true,
   'retraits.modifier',true,'retraits.refuser',true,'retraits.declarer_paiement_manuel',true,
   'retraits.preuves.lire',true,'journal_financier.lire',true,'remboursements.traiter',true,
   'litiges.lire',true,'litiges.traiter',true,'avantages.lire',true,'avantages.attribuer',true,
   'paiements.verifier',true,'kyc.gerer',true,'telephones.verifier',true
  ),
  'service_client',jsonb_build_object(
   'messages.lire',true,'messages.repondre',true,'reclamations.lire',true,'reclamations.traiter',true,
   'litiges.lire',true,'litiges.instruire',true,'avantages.lire',true,
   'kyc.gerer',true,'telephones.verifier',true
  )
 )
);
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_verifier_permission_annonces(p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT public.rocy_a_permission(p_permission);
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_compteurs_annonces()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.rocy_a_permission('produits.lire') THEN
    RAISE EXCEPTION 'Permission produits.lire requise.';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'en_attente',count(*) FILTER (WHERE statut='en_attente_validation'),
      'en_ligne',count(*) FILTER (WHERE statut IN ('en_ligne','en_pause_quota')),
      'suspendues',count(*) FILTER (WHERE statut='suspendue'),
      'refusees',count(*) FILTER (WHERE statut='refusee'),
      'rupture_stock',count(*) FILTER (WHERE statut IN ('en_ligne','en_pause_quota') AND quantite_stock=0),
      'modifications_en_attente',count(*) FILTER (WHERE revision_en_attente=true)
    )
    FROM public.produits
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_annonces_multidevise_v2()
RETURNS SETOF jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.rocy_a_permission('produits.lire') THEN
    RAISE EXCEPTION 'Permission produits.lire requise.';
  END IF;
  RETURN QUERY
  SELECT jsonb_build_object(
    'id',p.id,'nom',p.nom,'titre',p.titre,'prix',p.prix,
    'prix_montant',p.prix_montant,'devise_prix',p.devise_prix,
    'ville',p.ville,'categorie',p.categorie,'description',p.description,
    'photo',p.photo,'photo_url',p.photo_url,'photos',p.photos,
    'statut',p.statut,'motif_refus',p.motif_refus,'motif_suspension',p.motif_suspension,
    'vendeur_nom',p.vendeur_nom,'nom_vendeur',p.nom_vendeur,
    'nom_entreprise',p.nom_entreprise,'type_vendeur',p.type_vendeur,
    'created_at',p.created_at,'etat_produit',p.etat_produit,
    'mode_disponibilite',p.mode_disponibilite,'quantite_stock',p.quantite_stock,
    'valide_par',p.valide_par,'valide_le',p.valide_le,
    'revision_en_attente',p.revision_en_attente,
    'revision_en_attente_id',p.revision_en_attente_id,
    'revision_proposee',(SELECT r.donnees_proposees FROM public.rocy_revisions_annonces r WHERE r.id=p.revision_en_attente_id AND r.statut='en_attente')
  )
  FROM public.produits p
  WHERE p.statut IN ('en_attente_validation','en_ligne','en_pause_quota','refusee','suspendue')
  ORDER BY CASE WHEN p.statut='en_attente_validation' THEN 0 WHEN p.revision_en_attente THEN 1 ELSE 2 END,
           p.created_at DESC NULLS LAST
  LIMIT 500;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_historique_moderation()
RETURNS SETOF jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.rocy_a_permission('produits.lire') THEN
    RAISE EXCEPTION 'Permission produits.lire requise.';
  END IF;
  RETURN QUERY
  SELECT jsonb_build_object(
    'id',h.id,'produit_id',h.produit_id,'acteur_id',h.acteur_id,
    'acteur',COALESCE(NULLIF(pr.nom_complet,''),NULLIF(pr.nom,''),'Équipe ROCYINTER'),
    'action',h.action,'ancien_statut',h.ancien_statut,
    'nouveau_statut',h.nouveau_statut,'motif',h.motif,
    'details',h.details,'created_at',h.created_at
  )
  FROM public.rocy_historique_moderation_annonces h
  LEFT JOIN public.profils pr ON pr.id=h.acteur_id
  ORDER BY h.created_at DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_vendeurs_notes()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE v_rows jsonb;
BEGIN
  IF NOT public.rocy_a_permission('avis.lire') THEN
    RAISE EXCEPTION 'Permission avis.lire requise.';
  END IF;
  SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'moyenne')::numeric DESC,(x->>'nombre_avis')::integer DESC),'[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'vendeur_id',a.vendeur_id,
      'nom_vendeur',COALESCE(NULLIF(p.nom_entreprise,''),NULLIF(p.nom_complet,''),NULLIF(p.nom,''),'Vendeur ROCYINTER'),
      'photo_profil',p.photo_profil,
      'moyenne',round(avg(a.note)::numeric,2),
      'nombre_avis',count(*)::integer,
      'date_dernier_avis',max(a.created_at)
    ) x
    FROM public.rocy_avis_vendeurs a
    LEFT JOIN public.profils p ON p.id=a.vendeur_id
    WHERE a.statut='publie'
    GROUP BY a.vendeur_id,p.nom_entreprise,p.nom_complet,p.nom,p.photo_profil
  ) s;
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lire_avis_vendeur(p_vendeur_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE v_rows jsonb; v_stats jsonb; v_nom text;
BEGIN
  IF NOT public.rocy_a_permission('avis.lire') THEN
    RAISE EXCEPTION 'Permission avis.lire requise.';
  END IF;
  SELECT COALESCE(NULLIF(p.nom_entreprise,''),NULLIF(p.nom_complet,''),NULLIF(p.nom,''),'Vendeur ROCYINTER')
  INTO v_nom FROM public.profils p WHERE p.id=p_vendeur_id;
  SELECT public.rocy_stats_avis_vendeur(p_vendeur_id) INTO v_stats;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'avis_id',a.id,'commande_id',a.commande_id,'produit_id',a.produit_id,
    'nom_acheteur',a.nom_acheteur,'acheteur_id',a.acheteur_id,
    'nom_article',a.nom_article,'note',a.note,'commentaire',a.commentaire,
    'created_at',a.created_at
  ) ORDER BY a.created_at DESC),'[]'::jsonb)
  INTO v_rows FROM public.rocy_avis_vendeurs a
  WHERE a.vendeur_id=p_vendeur_id AND a.statut='publie';
  RETURN jsonb_build_object('vendeur_id',p_vendeur_id,'nom_vendeur',COALESCE(v_nom,'Vendeur ROCYINTER'),
    'statistiques',COALESCE(v_stats,'{}'::jsonb),'avis',COALESCE(v_rows,'[]'::jsonb));
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_annonces_a_verifier()
RETURNS TABLE(
 id bigint, nom text, titre text, prix bigint, prix_produit numeric, ville text,
 categorie text, description text, photo text, photo_url text, photos text[],
 statut text, motif_refus text, vendeur_nom text, nom_vendeur text,
 created_at timestamp with time zone, motif_suspension text, nom_entreprise text, type_vendeur text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NOT public.rocy_a_permission('produits.lire') THEN
    RAISE EXCEPTION 'Permission produits.lire requise.';
  END IF;
  RETURN QUERY
  SELECT p.id,p.nom,p.titre,p.prix,p.prix_produit,p.ville,
         p.categorie,p.description,p.photo,p.photo_url,p.photos,
         p.statut,p.motif_refus,p.vendeur_nom,p.nom_vendeur,
         p.created_at,p.motif_suspension,p.nom_entreprise,p.type_vendeur
  FROM public.produits p
  WHERE p.statut IN ('en_ligne','refusee','suspendue')
  ORDER BY p.created_at DESC NULLS LAST
  LIMIT 500;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_annonces_multidevise()
RETURNS TABLE(
 id bigint, nom text, titre text, prix bigint, prix_produit numeric, prix_montant numeric,
 devise_prix text, ville text, categorie text, description text, photo text, photo_url text,
 photos text[], statut text, motif_refus text, vendeur_nom text, nom_vendeur text,
 created_at timestamp with time zone, motif_suspension text, nom_entreprise text, type_vendeur text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NOT public.rocy_a_permission('produits.lire') THEN
    RAISE EXCEPTION 'Permission produits.lire requise.';
  END IF;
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
$function$;

DO $migration$
DECLARE
  v_def text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.rocy_admin_comptes_inscrits(integer,integer,text,text,text,text,text)'::regprocedure);
  v_new := replace(
    v_def,
    'or coalesce(v_access->>''role'','''')<>''service_client''',
    'or not public.rocy_a_permission(''kyc.gerer'')'
  );
  IF v_new = v_def THEN
    RAISE EXCEPTION 'Le contrôle d’accès de rocy_admin_comptes_inscrits n’a pas été trouvé.';
  END IF;
  v_new := replace(
    v_new,
    'count(*) filter(where role=''acheteur'')::integer acheteurs,',
    'count(*) filter(where role=''vendeur'')::integer acheteurs,'
  );
  EXECUTE v_new;
END;
$migration$;

DO $migration$
DECLARE
  v_def text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.rocy_confirmer_paiement_fedapay(uuid,text,bigint)'::regprocedure);
  v_new := replace(
    v_def,
    'ON CONFLICT(transaction_id) WHERE type_mouvement=''credit_vente'' AND transaction_id IS NOT NULL DO NOTHING;',
    'ON CONFLICT(transaction_id) WHERE type_mouvement=''credit_vente'' AND transaction_id IS NOT NULL AND statut <> ''annule'' DO NOTHING;'
  );
  IF v_new = v_def THEN
    RAISE EXCEPTION 'La clause ON CONFLICT du crédit vendeur n’a pas été trouvée.';
  END IF;
  EXECUTE v_new;
END;
$migration$;

DO $verification$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public'
      AND tablename='rocy_mouvements_vendeurs'
      AND indexname='idx_rocy_mouvements_credit_unique'
  ) THEN
    RAISE EXCEPTION 'Index unique de crédit vendeur absent.';
  END IF;
END;
$verification$;
