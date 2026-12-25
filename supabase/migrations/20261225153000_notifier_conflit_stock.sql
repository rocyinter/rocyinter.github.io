-- ROCYINTER — notifier les responsables lorsqu'un paiement révèle un conflit de stock
CREATE OR REPLACE FUNCTION public.rocy_notifier_conflit_stock_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE v_admin record;
BEGIN
  IF NEW.stock_deduction_statut IS DISTINCT FROM 'conflit'
     OR OLD.stock_deduction_statut IS NOT DISTINCT FROM 'conflit' THEN
    RETURN NEW;
  END IF;

  FOR v_admin IN
    SELECT p.id
    FROM public.profils p
    WHERE COALESCE(p.compte_bloque,false)=false
      AND (
        p.id='70220846-67a5-4f26-ac18-59adf380d9a0'::uuid
        OR EXISTS (
          SELECT 1
          FROM public.rocy_collaborateurs c
          WHERE c.user_id=p.id
            AND c.actif IS TRUE
            AND COALESCE(c.permissions,'{}'::jsonb) @> '{"commandes.lire":true}'::jsonb
        )
      )
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.notifications_utilisateurs n
      WHERE n.destinataire_id=v_admin.id
        AND n.type='conflit_stock_paiement'
        AND n.reference_type='commande'
        AND n.reference_id=NEW.id
    ) THEN
      INSERT INTO public.notifications_utilisateurs
        (destinataire_id,type,titre,message,reference_type,reference_id,donnees)
      VALUES
        (v_admin.id,'conflit_stock_paiement','Conflit de stock après paiement',
         'Une commande a été payée alors que la quantité disponible était insuffisante. Vérification administrative nécessaire. Aucun remboursement automatique n’a été déclenché.',
         'commande',NEW.id,
         jsonb_build_object(
           'commande_id',NEW.id,'produit_id',NEW.produit_id,
           'quantite_commandee',NEW.qty,
           'details',COALESCE(NEW.stock_conflit_details,'{}'::jsonb)
         ));
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.rocy_notifier_conflit_stock_admin() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_rocy_notifier_conflit_stock_admin ON public.commandes;
CREATE TRIGGER trg_rocy_notifier_conflit_stock_admin
AFTER UPDATE OF stock_deduction_statut ON public.commandes
FOR EACH ROW
WHEN (NEW.stock_deduction_statut='conflit' AND OLD.stock_deduction_statut IS DISTINCT FROM 'conflit')
EXECUTE FUNCTION public.rocy_notifier_conflit_stock_admin();
