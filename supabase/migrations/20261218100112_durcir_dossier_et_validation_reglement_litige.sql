
CREATE OR REPLACE FUNCTION public.rocy_traiter_litige_avec_reglement(
 p_litige_id uuid,p_decision text,p_note_resolution text,p_mode_retenue text,
 p_remboursement_acheteur bigint,p_montant_vendeur bigint,p_retour_marchandise boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
 l public.rocy_litiges%ROWTYPE; c public.commandes%ROWTYPE; t public.transactions%ROWTYPE;
 m public.rocy_mouvements_vendeurs%ROWTYPE;
 v_prix bigint; v_taux numeric; v_taux_retenue numeric; v_retenue bigint;
 v_remb bigint; v_vendeur bigint; v_statut text; v_reglement uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
 IF NOT public.rocy_a_permission('litiges.traiter') OR NOT public.rocy_a_permission('remboursements.traiter') THEN
  RAISE EXCEPTION 'Permissions de traitement du litige et du règlement financier requises.';
 END IF;
 IF p_litige_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('acheteur_favorise','accord_amiable') THEN
  RAISE EXCEPTION 'Identifiant ou décision de litige invalide.';
 END IF;
 IF p_note_resolution IS NULL OR length(trim(p_note_resolution))<10 OR length(trim(p_note_resolution))>5000 THEN
  RAISE EXCEPTION 'La justification doit contenir entre 10 et 5000 caractères.';
 END IF;
 IF p_mode_retenue IS NULL OR p_mode_retenue NOT IN ('commission','frais_gestion') THEN
  RAISE EXCEPTION 'Choisir commission ou frais_gestion.';
 END IF;
 IF p_remboursement_acheteur IS NULL OR p_remboursement_acheteur<0 OR p_montant_vendeur IS NULL
    OR p_montant_vendeur<0 OR p_retour_marchandise IS NULL THEN
  RAISE EXCEPTION 'Répartition financière incomplète ou invalide.';
 END IF;
 SELECT * INTO l FROM public.rocy_litiges WHERE id=p_litige_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Litige introuvable.'; END IF;
 IF l.statut NOT IN ('ouvert','en_examen') THEN RAISE EXCEPTION 'Ce litige a déjà été traité ou fermé.'; END IF;
 SELECT * INTO c FROM public.commandes WHERE id=l.commande_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable.'; END IF;
 SELECT * INTO t FROM public.transactions WHERE id=l.transaction_id AND commande_id=l.commande_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Transaction du litige introuvable.'; END IF;
 IF t.statut_escrow IS DISTINCT FROM 'fonds_bloques' OR t.date_paiement IS NULL THEN
  RAISE EXCEPTION 'Le règlement exige un paiement confirmé et des fonds toujours bloqués.';
 END IF;
 IF t.acheteur_id IS DISTINCT FROM l.acheteur_id OR t.vendeur_id IS DISTINCT FROM l.vendeur_id THEN
  RAISE EXCEPTION 'Incohérence acheteur/vendeur dans la transaction.';
 END IF;
 v_prix:=COALESCE(t.montant_articles,c.montant_articles,(c.prix*c.qty)::bigint);
 v_taux:=t.commission_taux;
 IF v_prix IS NULL OR v_prix<=0 OR v_taux IS NULL OR v_taux<=0 OR v_taux>100
    OR t.commission_montant IS NULL OR t.commission_montant<0 OR t.commission_montant>v_prix THEN
  RAISE EXCEPTION 'Montant des articles ou commission d’origine inexploitable.';
 END IF;
 IF t.montant_total<>v_prix+COALESCE(t.frais_service_acheteur,0) THEN
  RAISE EXCEPTION 'Le montant des articles ne correspond pas au montant payé enregistré.';
 END IF;
 IF p_mode_retenue='commission' THEN
  v_taux_retenue:=v_taux; v_retenue:=t.commission_montant;
 ELSE
  v_taux_retenue:=v_taux/2; v_retenue:=ceil(v_prix::numeric*v_taux/200)::bigint;
 END IF;
 v_remb:=p_remboursement_acheteur; v_vendeur:=p_montant_vendeur;
 IF v_retenue+v_remb+v_vendeur<>v_prix THEN
  RAISE EXCEPTION 'Répartition incorrecte : retenue + remboursement + vendeur doit égaler le prix des articles (% FCFA).',v_prix;
 END IF;
 IF v_remb>v_prix THEN RAISE EXCEPTION 'Le remboursement ne peut pas dépasser le prix des articles.'; END IF;
 IF p_retour_marchandise AND v_vendeur<>0 THEN
  RAISE EXCEPTION 'Si la marchandise retourne au vendeur, son montant attribué doit être nul.';
 END IF;
 SELECT * INTO m FROM public.rocy_mouvements_vendeurs
 WHERE transaction_id=t.id AND commande_id=c.id AND type_mouvement='credit_vente' AND statut='en_attente'
 FOR UPDATE;
 IF NOT FOUND OR m.vendeur_id IS DISTINCT FROM l.vendeur_id OR m.montant IS DISTINCT FROM t.vendeur_recoit THEN
  RAISE EXCEPTION 'Le crédit vendeur initial est absent ou incohérent; règlement impossible.';
 END IF;
 v_statut:=CASE WHEN v_remb>0 THEN 'a_effectuer' ELSE 'non_requis' END;
 INSERT INTO public.rocy_reglements_litiges(
  litige_id,commande_id,transaction_id,acheteur_id,vendeur_id,mode_retenue,prix_articles,
  taux_commission,taux_retenue,montant_retenu,remboursement_acheteur,montant_vendeur,
  retour_marchandise,remboursement_statut,decision_par
 ) VALUES(l.id,c.id,t.id,l.acheteur_id,l.vendeur_id,p_mode_retenue,v_prix,v_taux,v_taux_retenue,
  v_retenue,v_remb,v_vendeur,p_retour_marchandise,v_statut,auth.uid()) RETURNING id INTO v_reglement;
 UPDATE public.rocy_litiges SET statut='resolu',decision=p_decision,note_resolution=trim(p_note_resolution),
  traite_par=auth.uid(),updated_at=now(),resolved_at=now() WHERE id=p_litige_id;
 UPDATE public.rocy_litiges_instructions SET etat_transmission='decision_enregistree'
 WHERE litige_id=p_litige_id AND type_action='rapport_final' AND etat_transmission='soumis_pour_decision';
 INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
 VALUES(auth.uid(),'litige_reglement_financier_enregistre','decision_et_repartition_enregistrees_sans_remboursement_execute',
  jsonb_build_object('litige_id',l.id,'reglement_id',v_reglement,'commande_id',c.id,'decision',p_decision,
   'mode_retenue',p_mode_retenue,'prix_articles',v_prix,'taux_commission',v_taux,'taux_retenue',v_taux_retenue,
   'montant_retenu',v_retenue,'remboursement_acheteur',v_remb,'montant_vendeur',v_vendeur,
   'retour_marchandise',p_retour_marchandise,'remboursement_statut',v_statut,'fonds_escrow_toujours_bloques',true),'rpc');
 RETURN jsonb_build_object('success',true,'reglement_id',v_reglement,'prix_articles',v_prix,
  'mode_retenue',p_mode_retenue,'taux_retenue',v_taux_retenue,'montant_retenu',v_retenue,
  'remboursement_acheteur',v_remb,'montant_vendeur',v_vendeur,'remboursement_statut',v_statut,
  'fonds_escrow_toujours_bloques',true,'remboursement_execute',false);
END;$function$;

CREATE OR REPLACE FUNCTION public.rocy_lire_dossier_litige(p_litige_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE l jsonb; c jsonb; t jsonb; r jsonb; s jsonb; i jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
 IF NOT (public.rocy_a_permission('litiges.instruire') OR public.rocy_a_permission('litiges.lire')
  OR public.rocy_a_permission('litiges.traiter')) THEN
  RAISE EXCEPTION 'Permission insuffisante pour consulter ce dossier';
 END IF;
 SELECT to_jsonb(x) INTO l FROM public.rocy_litiges x WHERE x.id=p_litige_id;
 IF l IS NULL THEN RAISE EXCEPTION 'Litige introuvable'; END IF;
 SELECT to_jsonb(x) INTO c FROM public.commandes x WHERE x.id=(l->>'commande_id')::uuid;
 SELECT jsonb_build_object(
  'id',x.id,'commande_id',x.commande_id,'acheteur_id',x.acheteur_id,'vendeur_id',x.vendeur_id,
  'montant_total',x.montant_total,'montant_articles',x.montant_articles,
  'commission_taux',x.commission_taux,'commission_montant',x.commission_montant,
  'vendeur_recoit',x.vendeur_recoit,'statut_escrow',x.statut_escrow,'date_paiement',x.date_paiement
 ) INTO t FROM public.transactions x WHERE x.id=(l->>'transaction_id')::uuid;
 SELECT to_jsonb(x) INTO r FROM public.rocy_reglements_litiges x WHERE x.litige_id=p_litige_id;
 SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at ASC),'[]'::jsonb) INTO s
 FROM public.rocy_suivi_livraisons x WHERE x.commande_id=(l->>'commande_id')::uuid;
 SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at ASC),'[]'::jsonb) INTO i
 FROM public.rocy_litiges_instructions x WHERE x.litige_id=p_litige_id;
 RETURN jsonb_build_object('litige',l,'commande',c,'transaction',t,'reglement',r,
  'suivis_livraison',s,'instructions',i);
END;$function$;

REVOKE ALL ON FUNCTION public.rocy_traiter_litige_avec_reglement(uuid,text,text,text,bigint,bigint,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_traiter_litige_avec_reglement(uuid,text,text,text,bigint,bigint,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_lire_dossier_litige(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_lire_dossier_litige(uuid) TO authenticated;
