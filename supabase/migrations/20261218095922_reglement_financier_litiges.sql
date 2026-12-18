
CREATE TABLE public.rocy_reglements_litiges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 litige_id uuid NOT NULL UNIQUE REFERENCES public.rocy_litiges(id) ON DELETE RESTRICT,
 commande_id uuid NOT NULL UNIQUE REFERENCES public.commandes(id) ON DELETE RESTRICT,
 transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
 acheteur_id uuid NOT NULL, vendeur_id uuid NOT NULL,
 mode_retenue text NOT NULL CHECK(mode_retenue IN ('commission','frais_gestion')),
 prix_articles bigint NOT NULL CHECK(prix_articles>0),
 taux_commission numeric(6,3) NOT NULL CHECK(taux_commission>0 AND taux_commission<=100),
 taux_retenue numeric(6,3) NOT NULL CHECK(taux_retenue>0 AND taux_retenue<=100),
 montant_retenu bigint NOT NULL CHECK(montant_retenu>=0),
 remboursement_acheteur bigint NOT NULL CHECK(remboursement_acheteur>=0),
 montant_vendeur bigint NOT NULL CHECK(montant_vendeur>=0),
 retour_marchandise boolean NOT NULL DEFAULT false,
 remboursement_statut text NOT NULL CHECK(remboursement_statut IN ('non_requis','a_effectuer','declare_execute')),
 reference_remboursement text, preuve_remboursement text,
 remboursement_declare_par uuid, remboursement_declare_at timestamptz,
 decision_par uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(montant_retenu+remboursement_acheteur+montant_vendeur=prix_articles),
 CHECK(NOT retour_marchandise OR montant_vendeur=0),
 CHECK(
  (remboursement_statut='non_requis' AND remboursement_acheteur=0
   AND reference_remboursement IS NULL AND preuve_remboursement IS NULL
   AND remboursement_declare_par IS NULL AND remboursement_declare_at IS NULL)
  OR
  (remboursement_statut='a_effectuer' AND remboursement_acheteur>0
   AND reference_remboursement IS NULL AND preuve_remboursement IS NULL
   AND remboursement_declare_par IS NULL AND remboursement_declare_at IS NULL)
  OR
  (remboursement_statut='declare_execute' AND remboursement_acheteur>0
   AND reference_remboursement IS NOT NULL AND length(trim(reference_remboursement))>=3
   AND preuve_remboursement IS NOT NULL AND length(trim(preuve_remboursement))>=10
   AND remboursement_declare_par IS NOT NULL AND remboursement_declare_at IS NOT NULL)
 )
);
ALTER TABLE public.rocy_reglements_litiges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rocy_reglements_litiges FROM PUBLIC,anon,authenticated;
GRANT ALL ON TABLE public.rocy_reglements_litiges TO service_role;

DROP INDEX IF EXISTS public.idx_rocy_mouvements_credit_unique;
CREATE UNIQUE INDEX idx_rocy_mouvements_credit_unique
 ON public.rocy_mouvements_vendeurs(transaction_id)
 WHERE type_mouvement='credit_vente' AND transaction_id IS NOT NULL AND statut<>'annule';

CREATE OR REPLACE FUNCTION public.rocy_traiter_litige(p_litige_id uuid,p_decision text,p_note_resolution text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_litige public.rocy_litiges%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
 IF NOT public.rocy_a_permission('litiges.traiter') THEN RAISE EXCEPTION 'Permission de traitement des litiges refusée.'; END IF;
 IF p_litige_id IS NULL THEN RAISE EXCEPTION 'Identifiant du litige obligatoire.'; END IF;
 IF p_decision IS DISTINCT FROM 'vendeur_favorise' THEN
  RAISE EXCEPTION 'Une décision favorable à l’acheteur ou amiable exige un règlement financier explicite.';
 END IF;
 IF p_note_resolution IS NULL OR length(trim(p_note_resolution))<10 OR length(trim(p_note_resolution))>5000 THEN
  RAISE EXCEPTION 'La justification doit contenir entre 10 et 5000 caractères.';
 END IF;
 SELECT * INTO v_litige FROM public.rocy_litiges WHERE id=p_litige_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Litige introuvable.'; END IF;
 IF v_litige.statut NOT IN ('ouvert','en_examen') THEN RAISE EXCEPTION 'Ce litige a déjà été traité ou fermé.'; END IF;
 UPDATE public.rocy_litiges SET statut='resolu',decision='vendeur_favorise',
  note_resolution=trim(p_note_resolution),traite_par=auth.uid(),updated_at=now(),resolved_at=now()
 WHERE id=p_litige_id;
 UPDATE public.rocy_litiges_instructions SET etat_transmission='decision_enregistree'
 WHERE litige_id=p_litige_id AND type_action='rapport_final' AND etat_transmission='soumis_pour_decision';
 INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
 VALUES(auth.uid(),'litige_decision_enregistree','decision_vendeur_favorise_sans_mouvement_financier',
  jsonb_build_object('litige_id',p_litige_id,'decision','vendeur_favorise','commande_id',v_litige.commande_id),'rpc');
END;$function$;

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
 IF p_litige_id IS NULL OR p_decision NOT IN ('acheteur_favorise','accord_amiable') THEN
  RAISE EXCEPTION 'Identifiant ou décision de litige invalide.';
 END IF;
 IF p_note_resolution IS NULL OR length(trim(p_note_resolution))<10 OR length(trim(p_note_resolution))>5000 THEN
  RAISE EXCEPTION 'La justification doit contenir entre 10 et 5000 caractères.';
 END IF;
 IF p_mode_retenue NOT IN ('commission','frais_gestion') THEN RAISE EXCEPTION 'Choisir commission ou frais_gestion.'; END IF;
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

CREATE OR REPLACE FUNCTION public.rocy_enregistrer_remboursement_litige(
 p_litige_id uuid,p_reference_remboursement text,p_preuve_remboursement text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE r public.rocy_reglements_litiges%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
 IF NOT public.rocy_a_permission('remboursements.traiter') THEN RAISE EXCEPTION 'Permission de traitement des remboursements refusée.'; END IF;
 IF p_reference_remboursement IS NULL OR length(trim(p_reference_remboursement))<3 OR length(trim(p_reference_remboursement))>200 THEN
  RAISE EXCEPTION 'Référence réelle du remboursement obligatoire (3 à 200 caractères).';
 END IF;
 IF p_preuve_remboursement IS NULL OR length(trim(p_preuve_remboursement))<10 OR length(trim(p_preuve_remboursement))>2000 THEN
  RAISE EXCEPTION 'Une preuve ou description vérifiable du remboursement est obligatoire (10 à 2000 caractères).';
 END IF;
 SELECT * INTO r FROM public.rocy_reglements_litiges WHERE litige_id=p_litige_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Règlement financier du litige introuvable.'; END IF;
 IF r.remboursement_acheteur<=0 OR r.remboursement_statut IS DISTINCT FROM 'a_effectuer' THEN
  RAISE EXCEPTION 'Aucun remboursement en attente pour ce règlement.';
 END IF;
 UPDATE public.rocy_reglements_litiges SET remboursement_statut='declare_execute',
  reference_remboursement=trim(p_reference_remboursement),preuve_remboursement=trim(p_preuve_remboursement),
  remboursement_declare_par=auth.uid(),remboursement_declare_at=now(),updated_at=now() WHERE id=r.id;
 INSERT INTO public.rocy_journal_financier(acteur_id,commande_id,transaction_id,action,montant,resultat,details)
 VALUES(auth.uid(),r.commande_id,r.transaction_id,'remboursement_litige_execute_declare',r.remboursement_acheteur,
  'remboursement_manuelle_declare_avec_reference_et_preuve',
  jsonb_build_object('litige_id',p_litige_id,'reglement_id',r.id,'reference_remboursement',trim(p_reference_remboursement),
   'preuve_remboursement',trim(p_preuve_remboursement),'fonds_escrow_toujours_bloques',true,
   'verification_prestataire_automatique',false));
 INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
 VALUES(auth.uid(),'remboursement_litige_declare_execute','reference_et_preuve_enregistrees_verification_manuelle',
  jsonb_build_object('litige_id',p_litige_id,'reglement_id',r.id),'rpc');
 RETURN jsonb_build_object('success',true,'remboursement_statut','declare_execute',
  'montant',r.remboursement_acheteur,'verification_prestataire_automatique',false);
END;$function$;

CREATE OR REPLACE FUNCTION public.rocy_confirmer_credit_vendeur(p_commande_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
 v_acheteur uuid; v_vendeur uuid; v_statut text; t public.transactions%ROWTYPE;
 conf public.rocy_confirmations_reception%ROWTYPE; m public.rocy_mouvements_vendeurs%ROWTYPE;
 l public.rocy_litiges%ROWTYPE; r public.rocy_reglements_litiges%ROWTYPE;
 suivi text; montant_final bigint; nouveau_id uuid;
BEGIN
 IF auth.uid() IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
  RAISE EXCEPTION 'Réservé à l’administrateur principal';
 END IF;
 IF p_commande_id IS NULL THEN RAISE EXCEPTION 'Commande obligatoire'; END IF;
 SELECT acheteur_id,vendeur_id,statut INTO v_acheteur,v_vendeur,v_statut
 FROM public.commandes WHERE id=p_commande_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
 IF v_statut IS DISTINCT FROM 'colis_recu' THEN
  RAISE EXCEPTION 'Le crédit vendeur ne peut être rendu disponible qu’après l’autorisation administrative de réception.';
 END IF;
 SELECT * INTO t FROM public.transactions WHERE commande_id=p_commande_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Transaction introuvable'; END IF;
 IF t.acheteur_id IS DISTINCT FROM v_acheteur OR t.vendeur_id IS DISTINCT FROM v_vendeur THEN
  RAISE EXCEPTION 'Incohérence acheteur/vendeur';
 END IF;
 IF t.statut_escrow IS DISTINCT FROM 'fonds_bloques' OR t.date_paiement IS NULL THEN
  RAISE EXCEPTION 'Les fonds ne sont pas correctement bloqués';
 END IF;
 IF t.vendeur_recoit IS NULL OR t.vendeur_recoit<=0 THEN RAISE EXCEPTION 'Montant vendeur initial nul, négatif ou absent'; END IF;
 SELECT statut_suivi INTO suivi FROM public.rocy_suivi_livraisons
 WHERE commande_id=p_commande_id ORDER BY created_at DESC,id DESC LIMIT 1;
 IF suivi IS DISTINCT FROM 'livre_transporteur' THEN RAISE EXCEPTION 'La livraison du transporteur n’est pas confirmée'; END IF;
 SELECT * INTO conf FROM public.rocy_confirmations_reception
 WHERE commande_id=p_commande_id AND acheteur_id=v_acheteur FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Réception non confirmée par l’acheteur'; END IF;
 IF conf.created_at IS NULL OR conf.created_at>now()-interval '48 hours' THEN
  RAISE EXCEPTION 'Le délai de sécurité de 48 heures n’est pas écoulé';
 END IF;
 SELECT * INTO m FROM public.rocy_mouvements_vendeurs
 WHERE transaction_id=t.id AND commande_id=p_commande_id AND type_mouvement='credit_vente' AND statut='en_attente'
 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Crédit vendeur en attente introuvable'; END IF;
 IF m.vendeur_id IS DISTINCT FROM v_vendeur OR m.montant IS DISTINCT FROM t.vendeur_recoit OR m.montant<=0 THEN
  RAISE EXCEPTION 'Montant ou bénéficiaire du crédit incohérent';
 END IF;
 IF EXISTS(SELECT 1 FROM public.rocy_litiges WHERE commande_id=p_commande_id AND statut IN ('ouvert','en_examen')) THEN
  RAISE EXCEPTION 'Un litige actif bloque le crédit vendeur';
 END IF;
 SELECT l0.* INTO l
 FROM public.rocy_litiges l0
 LEFT JOIN public.rocy_reglements_litiges r0 ON r0.litige_id=l0.id
 WHERE l0.commande_id=p_commande_id
   AND (r0.id IS NOT NULL OR l0.decision IS DISTINCT FROM 'vendeur_favorise')
 ORDER BY (r0.id IS NOT NULL) DESC,l0.resolved_at DESC NULLS LAST,l0.created_at DESC
 LIMIT 1;
 IF l.id IS NOT NULL THEN
  SELECT * INTO r FROM public.rocy_reglements_litiges WHERE litige_id=l.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règlement financier du litige absent'; END IF;
  IF l.decision IS DISTINCT FROM 'acheteur_favorise' AND l.decision IS DISTINCT FROM 'accord_amiable' THEN
   RAISE EXCEPTION 'Décision de litige incompatible avec le règlement enregistré';
  END IF;
  IF r.transaction_id IS DISTINCT FROM t.id OR r.vendeur_id IS DISTINCT FROM v_vendeur THEN
   RAISE EXCEPTION 'Règlement financier incohérent';
  END IF;
  IF r.remboursement_acheteur>0 AND r.remboursement_statut IS DISTINCT FROM 'declare_execute' THEN
   RAISE EXCEPTION 'Le crédit vendeur reste bloqué tant que le remboursement acheteur n’est pas déclaré exécuté avec référence et preuve.';
  END IF;
  montant_final:=r.montant_vendeur;
  UPDATE public.rocy_mouvements_vendeurs SET statut='annule',confirme_at=now(),
   details=COALESCE(details,'{}'::jsonb)||jsonb_build_object('motif','remplacement_par_credit_final_apres_reglement_litige',
    'reglement_litige_id',r.id,'credit_initial_conserve_en_historique',true,'annule_par',auth.uid())
  WHERE id=m.id;
  IF montant_final>0 THEN
   INSERT INTO public.rocy_mouvements_vendeurs(vendeur_id,commande_id,transaction_id,type_mouvement,montant,statut,confirme_at,details)
   VALUES(v_vendeur,p_commande_id,t.id,'credit_vente',montant_final,'confirme',now(),
    jsonb_build_object('origine','reglement_litige','reglement_litige_id',r.id,'credit_initial_id',m.id,
     'disponible_au_retrait',true,'remboursement_acheteur_execute_ou_non_requis',true,
     'fonds_escrow_toujours_bloques',true,'transfert_reel_effectue',false))
   RETURNING id INTO nouveau_id;
  END IF;
  INSERT INTO public.rocy_journal_financier(acteur_id,commande_id,transaction_id,action,montant,
   statut_escrow_avant,statut_escrow_apres,resultat,details)
  VALUES(auth.uid(),p_commande_id,t.id,
   CASE WHEN montant_final>0 THEN 'credit_vendeur_reglement_litige_rendu_disponible' ELSE 'credit_vendeur_reglement_litige_annule' END,
   montant_final,t.statut_escrow,t.statut_escrow,
   CASE WHEN montant_final>0 THEN 'credit_final_disponible_sans_transfert' ELSE 'aucun_credit_vendeur_mis_a_disposition' END,
   jsonb_build_object('reglement_litige_id',r.id,'credit_initial_annule_id',m.id,'nouveau_credit_id',nouveau_id,
    'montant_vendeur_final',montant_final,'remboursement_statut',r.remboursement_statut,
    'fonds_escrow_toujours_bloques',true,'transfert_reel_effectue',false));
  RETURN jsonb_build_object('success',true,'montant',montant_final,
   'message','Règlement du litige appliqué; crédit vendeur final traité.',
   'fonds_escrow_toujours_bloques',true,'transfert_reel_effectue',false,'credit_initial_annule',true,
   'nouveau_credit_id',nouveau_id);
 END IF;

 UPDATE public.rocy_mouvements_vendeurs SET statut='confirme',confirme_at=now(),
  details=COALESCE(details,'{}'::jsonb)||jsonb_build_object('disponible_au_retrait',true,
   'date_confirmation_credit',now(),'confirme_par',auth.uid(),'fonds_escrow_toujours_bloques',true,
   'transfert_reel_effectue',false) WHERE id=m.id;
 INSERT INTO public.rocy_journal_financier(acteur_id,commande_id,transaction_id,action,montant,
  statut_escrow_avant,statut_escrow_apres,resultat,details)
 VALUES(auth.uid(),p_commande_id,t.id,'credit_vendeur_rendu_disponible',m.montant,t.statut_escrow,t.statut_escrow,
  'credit_disponible_sans_transfert',jsonb_build_object('mouvement_id',m.id,
   'confirmation_reception_id',conf.id,'dernier_suivi_livraison',suivi,
   'fonds_escrow_toujours_bloques',true,'transfert_reel_effectue',false));
 RETURN jsonb_build_object('success',true,'message','Crédit vendeur disponible, fonds toujours bloqués',
  'montant',m.montant,'transfert_reel_effectue',false);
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
 SELECT to_jsonb(x) INTO t FROM public.transactions x WHERE x.id=(l->>'transaction_id')::uuid;
 SELECT to_jsonb(x) INTO r FROM public.rocy_reglements_litiges x WHERE x.litige_id=p_litige_id;
 SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at ASC),'[]'::jsonb) INTO s
 FROM public.rocy_suivi_livraisons x WHERE x.commande_id=(l->>'commande_id')::uuid;
 SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at ASC),'[]'::jsonb) INTO i
 FROM public.rocy_litiges_instructions x WHERE x.litige_id=p_litige_id;
 RETURN jsonb_build_object('litige',l,'commande',c,'transaction',t,'reglement',r,
  'suivis_livraison',s,'instructions',i);
END;$function$;

REVOKE ALL ON FUNCTION public.rocy_traiter_litige(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_traiter_litige(uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_traiter_litige_avec_reglement(uuid,text,text,text,bigint,bigint,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_traiter_litige_avec_reglement(uuid,text,text,text,bigint,bigint,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_enregistrer_remboursement_litige(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_enregistrer_remboursement_litige(uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_confirmer_credit_vendeur(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_confirmer_credit_vendeur(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_lire_dossier_litige(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_lire_dossier_litige(uuid) TO authenticated;
