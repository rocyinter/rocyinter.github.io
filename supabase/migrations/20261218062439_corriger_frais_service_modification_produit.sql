-- ROCYINTER : aligner la modification d'annonce sur le modèle sans frais de service acheteur.
-- Seul frais_service change ; commission, taux et montant vendeur restent inchangés.

CREATE OR REPLACE FUNCTION public.rocy_modifier_produit(
    p_id bigint,
    p_nom text,
    p_prix bigint,
    p_categorie text,
    p_ville text,
    p_livraison text,
    p_description text,
    p_photo text DEFAULT NULL::text
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_uid uuid;
    v_role text;
    v_taux numeric;
    v_commission numeric;
    v_id bigint;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Connexion obligatoire.';
    END IF;

    IF public.rocy_compte_est_bloque() THEN
        RAISE EXCEPTION 'Votre compte est bloqué. Modification impossible.';
    END IF;

    SELECT role INTO v_role
    FROM public.profils
    WHERE id = v_uid;

    IF v_role NOT IN ('vendeur', 'admin') THEN
        RAISE EXCEPTION 'Accès réservé aux vendeurs.';
    END IF;

    IF p_nom IS NULL OR length(trim(p_nom)) = 0
       OR p_prix IS NULL OR p_prix <= 0
       OR p_ville IS NULL OR length(trim(p_ville)) = 0 THEN
        RAISE EXCEPTION 'Nom, prix et ville obligatoires.';
    END IF;

    v_taux := CASE
        WHEN p_prix <= 500000 THEN 8.5
        WHEN p_prix <= 2000000 THEN 7.5
        ELSE 6.5
    END;

    v_commission := round(p_prix * v_taux / 100, 2);

    UPDATE public.produits
    SET nom = trim(p_nom),
        titre = trim(p_nom),
        prix = p_prix,
        prix_produit = p_prix,
        categorie = p_categorie,
        ville = p_ville,
        livraison = p_livraison,
        description = p_description,
        commission = v_commission,
        commission_rocy = v_commission,
        commission_pourcentage = v_taux,
        frais_service = 0,
        montant_vendeur = p_prix - v_commission,
        photo = COALESCE(p_photo, photo),
        photo_url = COALESCE(p_photo, photo_url),
        image = COALESCE(p_photo, image)
    WHERE id = p_id
      AND (vendeur_id = v_uid OR v_role = 'admin')
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
        RAISE EXCEPTION 'Annonce introuvable ou accès non autorisé.';
    END IF;

    RETURN v_id;
END;
$function$;
