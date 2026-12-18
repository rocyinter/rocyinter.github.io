
ALTER TABLE public.rocy_reglements_litiges
 ADD COLUMN retour_statut text NOT NULL DEFAULT 'non_requis',
 ADD COLUMN retour_reference text,
 ADD COLUMN retour_preuve text,
 ADD COLUMN retour_confirme_par uuid,
 ADD COLUMN retour_confirme_at timestamptz;

ALTER TABLE public.rocy_reglements_litiges
 ADD CONSTRAINT rocy_reglement_retour_statut_check
 CHECK(retour_statut IN ('non_requis','a_retourner','retour_recu'));

ALTER TABLE public.rocy_reglements_litiges
 ADD CONSTRAINT rocy_reglement_retour_coherent_check
 CHECK(
  (NOT retour_marchandise AND retour_statut='non_requis'
   AND retour_reference IS NULL AND retour_preuve IS NULL
   AND retour_confirme_par IS NULL AND retour_confirme_at IS NULL)
  OR
  (retour_marchandise AND retour_statut='a_retourner'
   AND retour_reference IS NULL AND retour_preuve IS NULL
   AND retour_confirme_par IS NULL AND retour_confirme_at IS NULL)
  OR
  (retour_marchandise AND retour_statut='retour_recu'
   AND retour_reference IS NOT NULL AND length(trim(retour_reference))>=3
   AND retour_preuve IS NOT NULL AND length(trim(retour_preuve))>=10
   AND retour_confirme_par IS NOT NULL AND retour_confirme_at IS NOT NULL)
 );

CREATE OR REPLACE FUNCTION public.rocy_reglement_litige_initialiser_retour()
RETURNS trigger LANGUAGE plpgsql
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
BEGIN
 IF NOT NEW.retour_marchandise THEN
  NEW.retour_statut:='non_requis';
  NEW.retour_reference:=NULL;
  NEW.retour_preuve:=NULL;
  NEW.retour_confirme_par:=NULL;
  NEW.retour_confirme_at:=NULL;
 ELSIF NEW.retour_statut='non_requis' THEN
  NEW.retour_statut:='a_retourner';
 END IF;
 RETURN NEW;
END;$function$;

CREATE TRIGGER trg_rocy_reglement_litige_initialiser_retour
BEFORE INSERT OR UPDATE ON public.rocy_reglements_litiges
FOR EACH ROW EXECUTE FUNCTION public.rocy_reglement_litige_initialiser_retour();

CREATE OR REPLACE FUNCTION public.rocy_enregistrer_retour_marchandise_litige(
 p_litige_id uuid,p_reference_retour text,p_preuve_retour text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE r public.rocy_reglements_litiges%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
 IF NOT public.rocy_a_permission('litiges.traiter') THEN
  RAISE EXCEPTION 'Permission de traitement des litiges refusée.';
 END IF;
 IF p_litige_id IS NULL THEN RAISE EXCEPTION 'Identifiant du litige obligatoire.'; END IF;
 IF p_reference_retour IS NULL OR length(trim(p_reference_retour))<3 OR length(trim(p_reference_retour))>200 THEN
  RAISE EXCEPTION 'Référence de retour obligatoire (3 à 200 caractères).';
 END IF;
 IF p_preuve_retour IS NULL OR length(trim(p_preuve_retour))<10 OR length(trim(p_preuve_retour))>2000 THEN
  RAISE EXCEPTION 'Preuve de réception du retour obligatoire (10 à 2000 caractères).';
 END IF;
 SELECT * INTO r FROM public.rocy_reglements_litiges WHERE litige_id=p_litige_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Règlement financier du litige introuvable.'; END IF;
 IF NOT r.retour_marchandise OR r.retour_statut IS DISTINCT FROM 'a_retourner' THEN
  RAISE EXCEPTION 'Aucun retour de marchandise en attente de confirmation.';
 END IF;
 UPDATE public.rocy_reglements_litiges SET retour_statut='retour_recu',
  retour_reference=trim(p_reference_retour),retour_preuve=trim(p_preuve_retour),
  retour_confirme_par=auth.uid(),retour_confirme_at=now(),updated_at=now()
 WHERE id=r.id;
 INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
 VALUES(auth.uid(),'retour_marchandise_litige_confirme','reception_retour_declaree_avec_reference_et_preuve',
  jsonb_build_object('litige_id',p_litige_id,'reglement_id',r.id,
   'reference_retour',trim(p_reference_retour),'preuve_retour',trim(p_preuve_retour)),'rpc');
 RETURN jsonb_build_object('success',true,'retour_statut','retour_recu',
  'verification_transporteur_automatique',false);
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
  IF r.retour_marchandise AND r.retour_statut IS DISTINCT FROM 'retour_recu' THEN
   RAISE EXCEPTION 'Le crédit vendeur reste bloqué tant que la réception de la marchandise retournée n’est pas confirmée avec référence et preuve.';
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
     'retour_marchandise_recu_ou_non_requis',true,'fonds_escrow_toujours_bloques',true,'transfert_reel_effectue',false))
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
    'retour_statut',r.retour_statut,'fonds_escrow_toujours_bloques',true,'transfert_reel_effectue',false));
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

REVOKE ALL ON FUNCTION public.rocy_enregistrer_retour_marchandise_litige(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_enregistrer_retour_marchandise_litige(uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_confirmer_credit_vendeur(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_confirmer_credit_vendeur(uuid) TO authenticated;
