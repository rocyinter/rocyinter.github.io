CREATE OR REPLACE FUNCTION public.rocy_lister_litiges(p_statut text DEFAULT NULL::text, p_limite integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
 v_resultat jsonb;
BEGIN
 IF auth.uid() IS NULL THEN
  RAISE EXCEPTION 'Authentification requise';
 END IF;
 IF NOT (
  public.rocy_a_permission('litiges.lire')
  OR public.rocy_a_permission('litiges.instruire')
  OR public.rocy_a_permission('litiges.traiter')
 ) THEN
  RAISE EXCEPTION 'Permission insuffisante pour consulter les litiges';
 END IF;
 IF p_statut IS NOT NULL AND p_statut NOT IN ('ouvert','en_examen','resolu','ferme') THEN
  RAISE EXCEPTION 'Statut de litige invalide';
 END IF;
 IF p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 100 THEN
  RAISE EXCEPTION 'La limite doit être comprise entre 1 et 100';
 END IF;
 SELECT COALESCE(
  jsonb_agg(
   jsonb_build_object(
    'litige',to_jsonb(l),
    'commande',jsonb_build_object(
     'id',c.id,
     'nom_produit',c.nom_produit,
     'nom',c.nom,
     'prix',c.prix,
     'qty',c.qty,
     'montant_articles',c.montant_articles,
     'statut',c.statut
    )
   ) ORDER BY l.created_at DESC
  ),'[]'::jsonb
 ) INTO v_resultat
 FROM (
  SELECT * FROM public.rocy_litiges
  WHERE p_statut IS NULL OR statut=p_statut
  ORDER BY created_at DESC
  LIMIT p_limite
 ) l
 LEFT JOIN public.commandes c ON c.id=l.commande_id;
 RETURN v_resultat;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_lire_dossier_litige(p_litige_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
 l jsonb; c jsonb; t jsonb; r jsonb; s jsonb; i jsonb;
 v_peut_lire_remboursement boolean;
BEGIN
 IF auth.uid() IS NULL THEN
  RAISE EXCEPTION 'Authentification requise';
 END IF;
 IF NOT (
  public.rocy_a_permission('litiges.instruire')
  OR public.rocy_a_permission('litiges.lire')
  OR public.rocy_a_permission('litiges.traiter')
 ) THEN
  RAISE EXCEPTION 'Permission insuffisante pour consulter ce dossier';
 END IF;
 v_peut_lire_remboursement := public.rocy_a_permission('remboursements.traiter');
 SELECT to_jsonb(x) INTO l
 FROM public.rocy_litiges x WHERE x.id=p_litige_id;
 IF l IS NULL THEN RAISE EXCEPTION 'Litige introuvable'; END IF;
 SELECT jsonb_build_object(
  'id',x.id,
  'nom_produit',x.nom_produit,
  'nom',x.nom,
  'prix',x.prix,
  'qty',x.qty,
  'montant_articles',x.montant_articles,
  'statut',x.statut
 ) INTO c
 FROM public.commandes x WHERE x.id=(l->>'commande_id')::uuid;
 SELECT jsonb_build_object(
  'id',x.id,'commande_id',x.commande_id,'acheteur_id',x.acheteur_id,'vendeur_id',x.vendeur_id,
  'montant_total',x.montant_total,'montant_articles',x.montant_articles,
  'commission_taux',x.commission_taux,'commission_montant',x.commission_montant,
  'vendeur_recoit',x.vendeur_recoit,'statut_escrow',x.statut_escrow,'date_paiement',x.date_paiement
 ) INTO t FROM public.transactions x WHERE x.id=(l->>'transaction_id')::uuid;
 SELECT to_jsonb(x) INTO r
 FROM public.rocy_reglements_litiges x WHERE x.litige_id=p_litige_id;
 IF r IS NOT NULL AND NOT v_peut_lire_remboursement THEN
  r := r - ARRAY[
   'reference_remboursement',
   'preuve_remboursement',
   'remboursement_declare_par',
   'remboursement_declare_at',
   'preuve_remboursement_path'
  ]::text[];
 END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at ASC),'[]'::jsonb) INTO s
 FROM public.rocy_suivi_livraisons x WHERE x.commande_id=(l->>'commande_id')::uuid;
 SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at ASC),'[]'::jsonb) INTO i
 FROM public.rocy_litiges_instructions x WHERE x.litige_id=p_litige_id;
 RETURN jsonb_build_object(
  'litige',l,'commande',c,'transaction',t,'reglement',r,
  'suivis_livraison',s,'instructions',i
 );
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_lister_litiges(text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_lister_litiges(text,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_lire_dossier_litige(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_lire_dossier_litige(uuid) TO authenticated;