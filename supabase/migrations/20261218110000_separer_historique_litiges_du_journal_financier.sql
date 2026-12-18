-- ROCYINTER : séparer durablement les événements de litige du journal financier.
-- Les décisions et actes d'instruction sont administratifs, pas des mouvements d'argent.
-- Aucun mouvement historique n'est supprimé ni modifié.

ALTER TABLE public.rocy_litiges
  DROP CONSTRAINT IF EXISTS rocy_litiges_decision_check;
ALTER TABLE public.rocy_litiges
  ADD CONSTRAINT rocy_litiges_decision_check
  CHECK (decision IS NULL OR decision IN (
    'acheteur_favorise',
    'vendeur_favorise',
    'accord_amiable'
  ));

ALTER TABLE public.rocy_litiges_instructions
  DROP CONSTRAINT IF EXISTS rocy_litiges_instructions_solution_proposee_check;
ALTER TABLE public.rocy_litiges_instructions
  ADD CONSTRAINT rocy_litiges_instructions_solution_proposee_check
  CHECK (solution_proposee IS NULL OR solution_proposee IN (
    'acheteur_favorise',
    'vendeur_favorise',
    'accord_amiable',
    'aucune'
  ));

CREATE OR REPLACE FUNCTION public.rocy_demarrer_instruction_litige(p_litige_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_statut text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF NOT public.rocy_a_permission('litiges.instruire') THEN
    RAISE EXCEPTION 'Permission insuffisante';
  END IF;

  SELECT statut INTO v_statut
  FROM public.rocy_litiges
  WHERE id = p_litige_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Litige introuvable'; END IF;
  IF v_statut <> 'ouvert' THEN
    RAISE EXCEPTION 'Seul un litige ouvert peut passer en examen';
  END IF;

  UPDATE public.rocy_litiges
  SET statut = 'en_examen', updated_at = now()
  WHERE id = p_litige_id;

  INSERT INTO public.rocy_historique_administratif
    (acteur_id, action, resultat, details, source)
  VALUES (
    auth.uid(),
    'litige_instruction_demarree',
    'statut_passe_en_examen',
    jsonb_build_object(
      'litige_id', p_litige_id,
      'statut_avant', 'ouvert',
      'statut_apres', 'en_examen'
    ),
    'rpc'
  );
END;
$function$;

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
    'note_enquete','demande_preuve','reponse_partie','preuve_examinee',
    'rapport_final','proposition_solution','complement'
  ) THEN
    RAISE EXCEPTION 'Type d’intervention invalide';
  END IF;
  IF p_contenu IS NULL OR length(trim(p_contenu)) NOT BETWEEN 3 AND 10000 THEN
    RAISE EXCEPTION 'Le contenu doit contenir entre 3 et 10000 caractères';
  END IF;
  IF p_solution_proposee IS NOT NULL AND p_solution_proposee NOT IN (
    'acheteur_favorise','vendeur_favorise','accord_amiable','aucune'
  ) THEN
    RAISE EXCEPTION 'Solution proposée invalide';
  END IF;
  IF p_references_preuves IS NULL OR jsonb_typeof(p_references_preuves) <> 'array' THEN
    RAISE EXCEPTION 'Les références des preuves doivent être un tableau JSON';
  END IF;

  SELECT statut INTO v_statut
  FROM public.rocy_litiges
  WHERE id = p_litige_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Litige introuvable'; END IF;
  IF v_statut NOT IN ('ouvert','en_examen') THEN
    RAISE EXCEPTION 'Ce litige est déjà résolu ou fermé';
  END IF;

  INSERT INTO public.rocy_litiges_instructions (
    litige_id,auteur_id,type_action,contenu,solution_proposee,references_preuves
  ) VALUES (
    p_litige_id,auth.uid(),p_type_action,trim(p_contenu),
    p_solution_proposee,p_references_preuves
  ) RETURNING id INTO v_id;

  INSERT INTO public.rocy_historique_administratif
    (acteur_id, action, resultat, details, source)
  VALUES (
    auth.uid(),
    'litige_instruction_ajoutee',
    'instruction_enregistree',
    jsonb_build_object(
      'litige_id',p_litige_id,
      'instruction_id',v_id,
      'type_action',p_type_action,
      'solution_proposee',p_solution_proposee
    ),
    'rpc'
  );

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_soumettre_rapport_litige(
  p_litige_id uuid,
  p_contenu text,
  p_solution_proposee text,
  p_references_preuves jsonb DEFAULT '[]'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_instruction_id uuid;
  v_statut text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF NOT public.rocy_a_permission('litiges.instruire') THEN
    RAISE EXCEPTION 'Permission insuffisante pour soumettre un rapport';
  END IF;
  IF p_contenu IS NULL OR length(trim(p_contenu)) NOT BETWEEN 20 AND 10000 THEN
    RAISE EXCEPTION 'Le rapport doit contenir entre 20 et 10000 caractères';
  END IF;
  IF p_solution_proposee IS NULL OR p_solution_proposee NOT IN (
    'acheteur_favorise','vendeur_favorise','accord_amiable','aucune'
  ) THEN
    RAISE EXCEPTION 'Une proposition de solution valide est obligatoire';
  END IF;
  IF p_references_preuves IS NULL OR jsonb_typeof(p_references_preuves) <> 'array' THEN
    RAISE EXCEPTION 'Les références des preuves doivent être un tableau JSON';
  END IF;

  SELECT statut INTO v_statut
  FROM public.rocy_litiges
  WHERE id = p_litige_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Litige introuvable'; END IF;
  IF v_statut <> 'en_examen' THEN
    RAISE EXCEPTION 'Le litige doit être en examen avant la soumission du rapport';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.rocy_litiges_instructions
    WHERE litige_id = p_litige_id
      AND type_action = 'rapport_final'
      AND etat_transmission = 'soumis_pour_decision'
  ) THEN
    RAISE EXCEPTION 'Un rapport a déjà été soumis pour ce litige';
  END IF;

  INSERT INTO public.rocy_litiges_instructions (
    litige_id,auteur_id,type_action,contenu,solution_proposee,
    references_preuves,etat_transmission
  ) VALUES (
    p_litige_id,auth.uid(),'rapport_final',trim(p_contenu),
    p_solution_proposee,p_references_preuves,'soumis_pour_decision'
  ) RETURNING id INTO v_instruction_id;

  INSERT INTO public.rocy_historique_administratif
    (acteur_id,action,resultat,details,source)
  VALUES (
    auth.uid(),
    'litige_rapport_soumis',
    'rapport_transmis_pour_decision',
    jsonb_build_object(
      'litige_id',p_litige_id,
      'instruction_id',v_instruction_id,
      'solution_proposee',p_solution_proposee
    ),
    'rpc'
  );

  RETURN v_instruction_id;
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
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
  IF NOT public.rocy_a_permission('litiges.traiter') THEN
    RAISE EXCEPTION 'Permission de traitement des litiges refusée.';
  END IF;
  IF p_litige_id IS NULL THEN RAISE EXCEPTION 'Identifiant du litige obligatoire.'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN (
    'acheteur_favorise','vendeur_favorise','accord_amiable'
  ) THEN
    RAISE EXCEPTION 'Décision non autorisée.';
  END IF;
  IF p_note_resolution IS NULL
     OR length(trim(p_note_resolution)) < 10
     OR length(trim(p_note_resolution)) > 5000 THEN
    RAISE EXCEPTION 'La justification doit contenir entre 10 et 5000 caractères.';
  END IF;

  SELECT * INTO v_litige
  FROM public.rocy_litiges
  WHERE id = p_litige_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Litige introuvable.'; END IF;
  IF v_litige.statut NOT IN ('ouvert','en_examen') THEN
    RAISE EXCEPTION 'Ce litige a déjà été traité ou fermé.';
  END IF;

  UPDATE public.rocy_litiges
  SET statut='resolu',decision=p_decision,note_resolution=trim(p_note_resolution),
      traite_par=auth.uid(),updated_at=now(),resolved_at=now()
  WHERE id=p_litige_id;

  UPDATE public.rocy_litiges_instructions
  SET etat_transmission='decision_enregistree'
  WHERE litige_id=p_litige_id
    AND type_action='rapport_final'
    AND etat_transmission='soumis_pour_decision';

  INSERT INTO public.rocy_historique_administratif
    (acteur_id,action,resultat,details,source)
  VALUES (
    auth.uid(),
    'litige_decision_enregistree',
    'decision_administrative_enregistree_sans_mouvement_financier',
    jsonb_build_object(
      'litige_id',p_litige_id,
      'decision',p_decision,
      'commande_id',v_litige.commande_id
    ),
    'rpc'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_lire_historique_litige(
  p_litige_id uuid,
  p_limite integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_resultat jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  IF NOT (
    public.rocy_a_permission('litiges.lire')
    OR public.rocy_a_permission('litiges.instruire')
    OR public.rocy_a_permission('litiges.traiter')
  ) THEN RAISE EXCEPTION 'Permission insuffisante'; END IF;
  IF p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Limite invalide : choisir entre 1 et 200';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.rocy_litiges WHERE id=p_litige_id) THEN
    RAISE EXCEPTION 'Litige introuvable';
  END IF;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(h) ORDER BY h.created_at ASC,h.id ASC),
    '[]'::jsonb
  ) INTO v_resultat
  FROM (
    SELECT *
    FROM public.rocy_historique_administratif
    WHERE details->>'litige_id'=p_litige_id::text
    ORDER BY created_at ASC,id ASC
    LIMIT p_limite
  ) h;

  RETURN v_resultat;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_demarrer_instruction_litige(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_demarrer_instruction_litige(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_ajouter_instruction_litige(uuid,text,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_ajouter_instruction_litige(uuid,text,text,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_soumettre_rapport_litige(uuid,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_soumettre_rapport_litige(uuid,text,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_traiter_litige(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_traiter_litige(uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.rocy_lire_historique_litige(uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_lire_historique_litige(uuid,integer) TO authenticated;
