-- ROCYINTER — durcissement du suivi de stock
-- Les mouvements restent historisés même si un ancien article a été supprimé.
ALTER TABLE public.rocy_stock_mouvements
  DROP CONSTRAINT IF EXISTS rocy_stock_mouvements_produit_id_fkey,
  ALTER COLUMN produit_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.rocy_publier_produit_multidevise_stock(
  p_nom text, p_prix numeric, p_devise text, p_categorie text, p_ville text,
  p_livraison text, p_description text, p_photo text, p_photos text[],
  p_etat_produit text, p_mode_disponibilite text, p_quantite_stock integer
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE v_id bigint;
BEGIN
  IF p_etat_produit IS NULL OR p_etat_produit NOT IN ('Neuf','Très bon état','Bon état','Satisfaisant') THEN
    RAISE EXCEPTION 'Choisissez un état valide pour le produit.';
  END IF;
  IF p_mode_disponibilite IS NULL OR p_mode_disponibilite NOT IN (
    'disponible_immediatement','fabrication_sur_commande',
    'approvisionnement_apres_commande','precommande'
  ) THEN
    RAISE EXCEPTION 'Choisissez un mode de disponibilité valide.';
  END IF;
  IF p_quantite_stock IS NOT NULL AND p_quantite_stock < 0 THEN
    RAISE EXCEPTION 'La quantité en stock ne peut pas être négative.';
  END IF;
  IF p_mode_disponibilite='disponible_immediatement' AND p_quantite_stock IS NULL THEN
    RAISE EXCEPTION 'La quantité est obligatoire pour un article disponible immédiatement.';
  END IF;

  v_id := public.rocy_publier_produit_multidevise(
    p_nom,p_prix,p_devise,p_categorie,p_ville,p_livraison,p_description,p_photo,p_photos
  );
  UPDATE public.produits
     SET etat_produit=p_etat_produit,
         mode_disponibilite=p_mode_disponibilite,
         quantite_stock=p_quantite_stock
   WHERE id=v_id;
  RETURN v_id;
END;
$$;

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
DECLARE v_id bigint;
BEGIN
  IF p_etat_produit IS NULL OR p_etat_produit NOT IN ('Neuf','Très bon état','Bon état','Satisfaisant') THEN
    RAISE EXCEPTION 'Choisissez un état valide pour le produit.';
  END IF;
  IF p_mode_disponibilite IS NULL OR p_mode_disponibilite NOT IN (
    'disponible_immediatement','fabrication_sur_commande',
    'approvisionnement_apres_commande','precommande'
  ) THEN
    RAISE EXCEPTION 'Choisissez un mode de disponibilité valide.';
  END IF;
  IF p_quantite_stock IS NOT NULL AND p_quantite_stock < 0 THEN
    RAISE EXCEPTION 'La quantité en stock ne peut pas être négative.';
  END IF;
  IF p_mode_disponibilite='disponible_immediatement' AND p_quantite_stock IS NULL THEN
    RAISE EXCEPTION 'La quantité est obligatoire pour un article disponible immédiatement.';
  END IF;

  v_id := public.rocy_modifier_produit_multidevise(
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

CREATE OR REPLACE FUNCTION public.rocy_empecher_desactivation_stock_commandes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF OLD.quantite_stock IS NOT NULL
     AND NEW.quantite_stock IS NULL
     AND EXISTS (
       SELECT 1 FROM public.commandes c
       WHERE c.produit_id=OLD.id
         AND c.statut='en_attente_paiement'
         AND c.archivee_admin_at IS NULL
     ) THEN
    RAISE EXCEPTION 'Impossible de désactiver le suivi du stock tant que des commandes attendent leur paiement.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.rocy_empecher_desactivation_stock_commandes() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_rocy_empecher_desactivation_stock_commandes ON public.produits;
CREATE TRIGGER trg_rocy_empecher_desactivation_stock_commandes
BEFORE UPDATE OF quantite_stock ON public.produits
FOR EACH ROW
EXECUTE FUNCTION public.rocy_empecher_desactivation_stock_commandes();

NOTIFY pgrst, 'reload schema';
