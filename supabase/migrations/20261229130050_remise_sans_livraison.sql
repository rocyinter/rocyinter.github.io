ALTER TABLE public.commandes
 ADD COLUMN IF NOT EXISTS mode_livraison text NOT NULL DEFAULT 'avec',
 ADD COLUMN IF NOT EXISTS remise_vendeur_statut text,
 ADD COLUMN IF NOT EXISTS remise_vendeur_at timestamptz;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS mode_livraison text NOT NULL DEFAULT 'avec';
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='commandes_mode_livraison_check') THEN
  ALTER TABLE public.commandes ADD CONSTRAINT commandes_mode_livraison_check CHECK(mode_livraison IN ('avec','sans'));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='transactions_mode_livraison_check') THEN
  ALTER TABLE public.transactions ADD CONSTRAINT transactions_mode_livraison_check CHECK(mode_livraison IN ('avec','sans'));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='commandes_remise_vendeur_statut_check') THEN
  ALTER TABLE public.commandes ADD CONSTRAINT commandes_remise_vendeur_statut_check CHECK(remise_vendeur_statut IS NULL OR remise_vendeur_statut IN ('remise_directe_declaree','disponible_recuperation'));
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_creer_commande_multidevise(
 p_produit_id bigint,p_taille text,p_qty integer,p_frais_livraison numeric,p_devise_livraison text,p_mode_livraison text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_id uuid; v_prix numeric(18,2); v_devise text;
 v_livraison_devise text:=upper(coalesce(p_devise_livraison,'XOF')); v_mode text:=lower(coalesce(p_mode_livraison,''));
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
 IF v_mode NOT IN ('avec','sans') THEN RAISE EXCEPTION 'Mode de livraison invalide.'; END IF;
 IF p_frais_livraison IS NULL OR p_frais_livraison<0 OR p_frais_livraison>9999999999999999.99
 OR p_frais_livraison<>round(p_frais_livraison,2) OR v_livraison_devise NOT IN ('XOF','EUR','USD','GBP','NGN','GHS')
 OR (v_livraison_devise='XOF' AND p_frais_livraison<>trunc(p_frais_livraison))
 OR (v_mode='sans' AND (p_frais_livraison<>0 OR v_livraison_devise<>'XOF')) THEN
  RAISE EXCEPTION 'Frais ou devise de livraison invalides.';
 END IF;
 SELECT coalesce(prix_montant,prix::numeric),coalesce(devise_prix,'XOF') INTO v_prix,v_devise
 FROM public.produits WHERE id=p_produit_id AND statut='en_ligne';
 IF NOT FOUND THEN RAISE EXCEPTION 'Ce produit est introuvable.'; END IF;
 v_id:=public.rocy_acheteur_creer_commande(p_produit_id,p_taille,p_qty);
 UPDATE public.commandes SET montant_articles_original=v_prix*p_qty,devise_articles_original=v_devise,
 frais_livraison_original=p_frais_livraison,devise_livraison_original=v_livraison_devise,mode_livraison=v_mode WHERE id=v_id;
 UPDATE public.transactions SET montant_articles_original=v_prix*p_qty,devise_articles_original=v_devise,
 frais_livraison_original=p_frais_livraison,devise_livraison_original=v_livraison_devise,mode_livraison=v_mode WHERE commande_id=v_id;
 RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_creer_commande_multidevise(
 p_produit_id bigint,p_taille text,p_qty integer,p_frais_livraison numeric DEFAULT 0,p_devise_livraison text DEFAULT 'XOF'
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
BEGIN
 RETURN public.rocy_acheteur_creer_commande_multidevise(p_produit_id,p_taille,p_qty,p_frais_livraison,p_devise_livraison,
 CASE WHEN p_frais_livraison=0 THEN 'sans' ELSE 'avec' END);
END;
$function$;
REVOKE ALL ON FUNCTION public.rocy_acheteur_creer_commande_multidevise(bigint,text,integer,numeric,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_creer_commande_multidevise(bigint,text,integer,numeric,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rocy_vendeur_declarer_mode_remise(p_commande_id uuid,p_type_remise text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_acheteur_id uuid; v_nom_produit text; v_statut text; v_mode text; v_remise text; v_titre text; v_message text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
 IF p_type_remise IS NULL OR p_type_remise NOT IN ('remise_directe_declaree','disponible_recuperation') THEN RAISE EXCEPTION 'Type de remise invalide.'; END IF;
 SELECT c.acheteur_id,c.nom_produit,c.statut,c.mode_livraison,c.remise_vendeur_statut
 INTO v_acheteur_id,v_nom_produit,v_statut,v_mode,v_remise
 FROM public.commandes c WHERE c.id=p_commande_id AND c.vendeur_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable ou accès interdit.'; END IF;
 IF v_mode IS DISTINCT FROM 'sans' THEN RAISE EXCEPTION 'Cette commande suit le parcours avec livraison.'; END IF;
 IF v_statut IS DISTINCT FROM 'paiement_confirme' THEN RAISE EXCEPTION 'La déclaration est possible uniquement après confirmation du paiement.'; END IF;
 IF v_remise IS NOT NULL THEN RAISE EXCEPTION 'Une déclaration de remise existe déjà pour cette commande.'; END IF;
 IF EXISTS(SELECT 1 FROM public.rocy_confirmations_reception r WHERE r.commande_id=p_commande_id) THEN RAISE EXCEPTION 'La réception de cette commande est déjà confirmée.'; END IF;
 UPDATE public.commandes SET remise_vendeur_statut=p_type_remise,remise_vendeur_at=now() WHERE id=p_commande_id;
 IF p_type_remise='remise_directe_declaree' THEN
  v_titre:='Remise directe déclarée';
  v_message:='Le vendeur déclare avoir remis directement votre article « '||left(coalesce(v_nom_produit,'article'),160)||' ». Confirmez personnellement uniquement si vous l’avez réellement reçu.';
 ELSE
  v_titre:='Article disponible pour récupération';
  v_message:='Le vendeur indique que votre article « '||left(coalesce(v_nom_produit,'article'),160)||' » est disponible pour récupération. Confirmez personnellement après l’avoir récupéré.';
 END IF;
 IF v_acheteur_id IS NOT NULL THEN
  PERFORM public.rocy_notification_creer_interne(v_acheteur_id,p_type_remise,v_titre,v_message,'commande',p_commande_id,
   jsonb_build_object('commande_id',p_commande_id,'mode_livraison','sans','remise_vendeur_statut',p_type_remise));
 END IF;
 RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.rocy_vendeur_declarer_mode_remise(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_declarer_mode_remise(uuid,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_confirmer_reception(p_commande_id uuid,p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_acheteur_id uuid; v_transaction_id uuid; v_statut_escrow text; v_date_paiement timestamptz;
 v_mode_livraison text; v_remise_vendeur text; v_dernier_suivi text; v_confirmation_id uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
 IF p_commande_id IS NULL THEN RAISE EXCEPTION 'Identifiant de commande manquant.'; END IF;
 SELECT c.acheteur_id,c.mode_livraison,c.remise_vendeur_statut,t.id,t.statut_escrow,t.date_paiement
 INTO v_acheteur_id,v_mode_livraison,v_remise_vendeur,v_transaction_id,v_statut_escrow,v_date_paiement
 FROM public.commandes c JOIN public.transactions t ON t.commande_id=c.id WHERE c.id=p_commande_id FOR UPDATE OF c,t;
 IF NOT FOUND THEN RAISE EXCEPTION 'Commande ou transaction correspondante introuvable.'; END IF;
 IF v_acheteur_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Seul l’acheteur concerné peut confirmer la réception.'; END IF;
 IF v_statut_escrow IS DISTINCT FROM 'fonds_bloques' OR v_date_paiement IS NULL THEN
  RAISE EXCEPTION 'Le paiement doit être confirmé et les fonds doivent être bloqués.';
 END IF;
 IF v_mode_livraison='sans' THEN
  IF v_remise_vendeur IS NULL OR v_remise_vendeur NOT IN ('remise_directe_declaree','disponible_recuperation') THEN
   RAISE EXCEPTION 'Le vendeur doit d’abord déclarer la remise directe ou la disponibilité pour récupération.';
  END IF;
 ELSIF v_mode_livraison='avec' THEN
  SELECT s.statut_suivi INTO v_dernier_suivi FROM public.rocy_suivi_livraisons s
  WHERE s.commande_id=p_commande_id ORDER BY s.created_at DESC,s.id DESC LIMIT 1;
  IF v_dernier_suivi IS DISTINCT FROM 'livre_transporteur' THEN RAISE EXCEPTION 'La livraison doit d’abord être signalée comme effectuée par le transporteur.'; END IF;
 ELSE RAISE EXCEPTION 'Mode de livraison de la commande invalide.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.rocy_litiges l WHERE l.commande_id=p_commande_id AND l.statut IN ('ouvert','en_examen')) THEN
  RAISE EXCEPTION 'Impossible de confirmer : un litige est en cours.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.rocy_confirmations_reception r WHERE r.commande_id=p_commande_id) THEN
  RAISE EXCEPTION 'Cette commande a déjà été confirmée comme reçue.';
 END IF;
 INSERT INTO public.rocy_confirmations_reception(commande_id,acheteur_id,note)
 VALUES(p_commande_id,auth.uid(),NULLIF(trim(p_note),'')) RETURNING id INTO v_confirmation_id;
 INSERT INTO public.rocy_historique_administratif(acteur_id,action,resultat,details,source)
 VALUES(auth.uid(),'acheteur_confirme_reception','confirmation_enregistree_sans_liberation_fonds',
 jsonb_build_object('confirmation_id',v_confirmation_id,'commande_id',p_commande_id,'transaction_id',v_transaction_id,
 'mode_livraison',v_mode_livraison,'remise_vendeur_statut',v_remise_vendeur,'dernier_suivi_transporteur',v_dernier_suivi,
 'statut_escrow_inchange',v_statut_escrow,'fonds_liberes',false,'note',NULLIF(trim(p_note),'')),'rpc');
 RETURN v_confirmation_id;
END;
$function$;
