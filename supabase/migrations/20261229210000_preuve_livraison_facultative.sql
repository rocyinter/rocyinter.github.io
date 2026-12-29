-- Rendre facultative la photo de preuve du suivi administratif des livraisons.
-- La validation des formats, du chemin et de l'existence du fichier reste active
-- lorsqu'une photo est fournie. Seule l'obligation de joindre une preuve est retirée.
CREATE OR REPLACE FUNCTION public.rocy_livraison_ajouter_suivi(
  p_commande_id uuid,
  p_statut_suivi text,
  p_preuve_livraison text DEFAULT NULL::text,
  p_note text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'storage', 'pg_temp'
AS $function$
DECLARE
    v_id uuid;
    v_preuve text;
    v_statut_commande text;
    v_statut_escrow text;
    v_date_paiement timestamptz;
    v_dernier_suivi text;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
    IF NOT public.rocy_a_permission('livraisons.modifier') THEN
        RAISE EXCEPTION 'Permission refusée : suivi des livraisons.';
    END IF;
    IF p_commande_id IS NULL THEN RAISE EXCEPTION 'Identifiant de commande manquant.'; END IF;
    IF p_statut_suivi NOT IN ('pris_en_charge','en_transit','tentative_livraison','livre_transporteur','incident') THEN
        RAISE EXCEPTION 'Étape de livraison non autorisée.';
    END IF;

    SELECT c.statut INTO v_statut_commande FROM public.commandes c WHERE c.id=p_commande_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable.'; END IF;
    IF v_statut_commande IS DISTINCT FROM 'envoye' THEN
        RAISE EXCEPTION 'Le suivi logistique est autorisé uniquement après la déclaration d’expédition du vendeur.';
    END IF;

    SELECT t.statut_escrow,t.date_paiement INTO v_statut_escrow,v_date_paiement
    FROM public.transactions t WHERE t.commande_id=p_commande_id FOR UPDATE;
    IF NOT FOUND OR v_statut_escrow IS DISTINCT FROM 'fonds_bloques' OR v_date_paiement IS NULL THEN
        RAISE EXCEPTION 'Le paiement doit être confirmé et les fonds bloqués avant le suivi logistique.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.rocy_confirmations_reception r WHERE r.commande_id=p_commande_id) THEN
        RAISE EXCEPTION 'Le suivi ne peut plus être modifié après la confirmation de réception de l’acheteur.';
    END IF;

    SELECT s.statut_suivi INTO v_dernier_suivi
    FROM public.rocy_suivi_livraisons s WHERE s.commande_id=p_commande_id
    ORDER BY s.created_at DESC,s.id DESC LIMIT 1;

    IF v_dernier_suivi IS NULL THEN
        IF p_statut_suivi IS DISTINCT FROM 'pris_en_charge' THEN
            RAISE EXCEPTION 'La première étape doit être « pris en charge ».';
        END IF;
    ELSE
        IF NOT (
            (v_dernier_suivi='pris_en_charge' AND p_statut_suivi IN ('en_transit','incident'))
            OR (v_dernier_suivi='en_transit' AND p_statut_suivi IN ('tentative_livraison','livre_transporteur','incident'))
            OR (v_dernier_suivi='tentative_livraison' AND p_statut_suivi IN ('en_transit','livre_transporteur','incident'))
            OR (v_dernier_suivi='incident' AND p_statut_suivi IN ('en_transit','tentative_livraison'))
        ) THEN RAISE EXCEPTION 'Cette étape ne respecte pas l’ordre du suivi logistique.'; END IF;
    END IF;

    v_preuve:=NULLIF(trim(p_preuve_livraison),'');
    IF v_preuve IS NOT NULL AND length(v_preuve)>2000 THEN
        RAISE EXCEPTION 'La preuve ne peut pas dépasser 2 000 caractères.';
    END IF;
    IF v_preuve IS NOT NULL AND lower(left(v_preuve,8))<>'https://' THEN
        IF (storage.foldername(v_preuve))[1] IS DISTINCT FROM auth.uid()::text
           OR (storage.foldername(v_preuve))[2] IS DISTINCT FROM p_commande_id::text
           OR split_part(v_preuve,'/',3) NOT LIKE 'admin-%'
           OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='preuves_expedition' AND o.name=v_preuve) THEN
            RAISE EXCEPTION 'La photo de preuve est invalide ou ne correspond pas à cette commande.';
        END IF;
    END IF;

    -- Aucune preuve n'est exigée : si elle est fournie, elle est tout de même contrôlée.
    INSERT INTO public.rocy_suivi_livraisons(commande_id,statut_suivi,preuve_livraison,note,auteur_id)
    VALUES(p_commande_id,p_statut_suivi,v_preuve,NULLIF(trim(p_note),''),auth.uid())
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$function$;
