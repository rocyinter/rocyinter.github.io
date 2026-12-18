
-- ROCYINTER : aucun remboursement acheteur n'est activé pour le moment.
-- Les décisions/instructions de litige restent dans leurs tables dédiées.
-- Le journal financier ne reçoit que les mouvements d'argent réels.

CREATE OR REPLACE FUNCTION public.rocy_ajouter_instruction_litige(
    p_litige_id uuid,
    p_type_action text,
    p_contenu text,
    p_solution_proposee text DEFAULT NULL::text,
    p_references_preuves jsonb DEFAULT '[]'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_id uuid;
    v_statut text;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification requise';
    END IF;

    IF NOT public.rocy_a_permission('litiges.instruire') THEN
        RAISE EXCEPTION 'Permission insuffisante pour instruire ce litige';
    END IF;

    IF p_type_action IS NULL OR p_type_action NOT IN (
        'note_enquete',
        'demande_preuve',
        'reponse_partie',
        'preuve_examinee',
        'rapport_final',
        'proposition_solution',
        'complement'
    ) THEN
        RAISE EXCEPTION 'Type d’intervention invalide';
    END IF;

    IF p_contenu IS NULL
       OR length(trim(p_contenu)) NOT BETWEEN 3 AND 10000 THEN
        RAISE EXCEPTION 'Le contenu doit contenir entre 3 et 10000 caractères';
    END IF;

    IF p_solution_proposee IS NOT NULL
       AND p_solution_proposee NOT IN (
           'acheteur_favorise',
           'vendeur_favorise',
           'accord_amiable',
           'aucune'
       ) THEN
        RAISE EXCEPTION 'Solution proposée invalide. Aucun remboursement acheteur n’est prévu.';
    END IF;

    IF p_references_preuves IS NULL
       OR jsonb_typeof(p_references_preuves) <> 'array' THEN
        RAISE EXCEPTION 'Les références des preuves doivent être un tableau JSON';
    END IF;

    SELECT statut
    INTO v_statut
    FROM public.rocy_litiges
    WHERE id = p_litige_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Litige introuvable';
    END IF;

    IF v_statut NOT IN ('ouvert', 'en_examen') THEN
        RAISE EXCEPTION 'Ce litige est déjà résolu ou fermé';
    END IF;

    INSERT INTO public.rocy_litiges_instructions (
        litige_id, auteur_id, type_action, contenu,
        solution_proposee, references_preuves
    )
    VALUES (
        p_litige_id, auth.uid(), p_type_action, trim(p_contenu),
        p_solution_proposee, p_references_preuves
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_traiter_litige(
    p_litige_id uuid,
    p_decision text,
    p_note_resolution text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_litige public.rocy_litiges%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Connexion requise.';
    END IF;

    IF NOT public.rocy_a_permission('litiges.traiter') THEN
        RAISE EXCEPTION 'Permission de traitement des litiges refusée.';
    END IF;

    IF p_litige_id IS NULL THEN
        RAISE EXCEPTION 'Identifiant du litige obligatoire.';
    END IF;

    IF p_decision IS NULL OR p_decision NOT IN (
        'acheteur_favorise',
        'vendeur_favorise',
        'accord_amiable'
    ) THEN
        RAISE EXCEPTION 'Décision non autorisée. Le remboursement acheteur n’est pas disponible.';
    END IF;

    IF p_note_resolution IS NULL
       OR length(trim(p_note_resolution)) < 10
       OR length(trim(p_note_resolution)) > 5000 THEN
        RAISE EXCEPTION
            'La justification doit contenir entre 10 et 5000 caractères.';
    END IF;

    SELECT *
    INTO v_litige
    FROM public.rocy_litiges
    WHERE id = p_litige_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Litige introuvable.';
    END IF;

    IF v_litige.statut NOT IN ('ouvert', 'en_examen') THEN
        RAISE EXCEPTION 'Ce litige a déjà été traité ou fermé.';
    END IF;

    UPDATE public.rocy_litiges
    SET
        statut = 'resolu',
        decision = p_decision,
        note_resolution = trim(p_note_resolution),
        traite_par = auth.uid(),
        updated_at = now(),
        resolved_at = now()
    WHERE id = p_litige_id;

    UPDATE public.rocy_litiges_instructions
    SET etat_transmission = 'decision_enregistree'
    WHERE litige_id = p_litige_id
      AND type_action = 'rapport_final'
      AND etat_transmission = 'soumis_pour_decision';
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_ajouter_instruction_litige(uuid,text,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_ajouter_instruction_litige(uuid,text,text,text,jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.rocy_traiter_litige(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_traiter_litige(uuid,text,text) TO authenticated;
