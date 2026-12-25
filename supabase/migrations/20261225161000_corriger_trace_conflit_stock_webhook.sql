-- ROCYINTER — ne jamais bloquer un webhook de paiement à cause d'une trace nécessitant auth.uid()
CREATE OR REPLACE FUNCTION public.rocy_deduire_stock_apres_paiement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_produit public.produits%ROWTYPE;
  v_details jsonb;
BEGIN
  IF NEW.statut IS DISTINCT FROM 'paiement_confirme'
     OR OLD.statut IS NOT DISTINCT FROM 'paiement_confirme' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM public.rocy_stock_mouvements m WHERE m.commande_id=NEW.id) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_produit
  FROM public.produits
  WHERE id=NEW.produit_id
  FOR UPDATE;

  IF NOT FOUND THEN
    v_details:=jsonb_build_object('raison','produit_introuvable','produit_id',NEW.produit_id);
    UPDATE public.commandes
       SET stock_deduction_statut='conflit',
           stock_conflit_le=now(),
           stock_conflit_details=v_details
     WHERE id=NEW.id;
    INSERT INTO public.rocy_stock_mouvements
      (produit_id,commande_id,vendeur_id,acheteur_id,quantite,type_mouvement,details)
    VALUES
      (NEW.produit_id,NEW.id,NEW.vendeur_id,NEW.acheteur_id,NEW.qty,'conflit_paiement',v_details);
    INSERT INTO public.traces_rocy
      (produit_id,email_user,action,page,date_action,user_id,niveau,type_evenement,source,message,details)
    VALUES
      (coalesce(NEW.produit_id::text,''),NULL,'conflit_stock_paiement','admin:stock',now(),NULL,
       'critical','security_event','paiement',
       'Conflit de stock après paiement confirmé : produit introuvable.',
       jsonb_build_object('commande_id',NEW.id,'produit_id',NEW.produit_id,'raison','produit_introuvable'));
    RETURN NEW;
  END IF;

  IF v_produit.quantite_stock IS NULL THEN
    UPDATE public.commandes SET stock_deduction_statut='non_suivi' WHERE id=NEW.id;
    INSERT INTO public.rocy_stock_mouvements
      (produit_id,commande_id,vendeur_id,acheteur_id,quantite,type_mouvement,details)
    VALUES
      (NEW.produit_id,NEW.id,NEW.vendeur_id,NEW.acheteur_id,NEW.qty,'stock_non_suivi',
       jsonb_build_object('mode_disponibilite',v_produit.mode_disponibilite));
    RETURN NEW;
  END IF;

  IF v_produit.quantite_stock>=NEW.qty THEN
    UPDATE public.produits SET quantite_stock=quantite_stock-NEW.qty WHERE id=NEW.produit_id;
    UPDATE public.commandes SET stock_deduction_statut='deduit',stock_deduit_le=now() WHERE id=NEW.id;
    INSERT INTO public.rocy_stock_mouvements
      (produit_id,commande_id,vendeur_id,acheteur_id,quantite,quantite_avant,quantite_apres,type_mouvement,details)
    VALUES
      (NEW.produit_id,NEW.id,NEW.vendeur_id,NEW.acheteur_id,NEW.qty,
       v_produit.quantite_stock,v_produit.quantite_stock-NEW.qty,'deduction_paiement',
       jsonb_build_object('declencheur','confirmation_paiement'));
  ELSE
    v_details:=jsonb_build_object(
      'raison','stock_insuffisant_apres_paiement',
      'quantite_demandee',NEW.qty,
      'quantite_restante',v_produit.quantite_stock,
      'mode_disponibilite',v_produit.mode_disponibilite,
      'paiement_confirme',true,
      'remboursement_automatique',false
    );
    UPDATE public.commandes
       SET stock_deduction_statut='conflit',
           stock_conflit_le=now(),
           stock_conflit_details=v_details
     WHERE id=NEW.id;
    INSERT INTO public.rocy_stock_mouvements
      (produit_id,commande_id,vendeur_id,acheteur_id,quantite,quantite_avant,quantite_apres,type_mouvement,details)
    VALUES
      (NEW.produit_id,NEW.id,NEW.vendeur_id,NEW.acheteur_id,NEW.qty,
       v_produit.quantite_stock,v_produit.quantite_stock,'conflit_paiement',v_details);
    INSERT INTO public.traces_rocy
      (produit_id,email_user,action,page,date_action,user_id,niveau,type_evenement,source,message,details)
    VALUES
      (coalesce(NEW.produit_id::text,''),NULL,'conflit_stock_paiement','admin:stock',now(),NULL,
       'critical','security_event','paiement',
       'Conflit de stock : paiement confirmé sans quantité suffisante.',
       jsonb_build_object(
         'commande_id',NEW.id,'produit_id',NEW.produit_id,
         'vendeur_id',NEW.vendeur_id,'acheteur_id',NEW.acheteur_id,
         'quantite_demandee',NEW.qty,'quantite_restante',v_produit.quantite_stock,
         'remboursement_automatique',false
       ));
  END IF;
  RETURN NEW;
END;
$$;
