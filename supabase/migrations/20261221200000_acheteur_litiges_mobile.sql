-- ROCYINTER — Proposition d'adaptation Supabase pour les litiges acheteurs
-- BROUILLON DE REVUE UNIQUEMENT.
-- Ce fichier n'est PAS une migration déployée. Ne pas exécuter en production
-- avant revue, tests sur une branche Supabase de développement et approbation distincte.
--
-- Constat vérifié en lecture seule :
--   * rocy_litiges et rocy_litiges_instructions ont RLS activé sans policy directe.
--   * rocy_lire_dossier_litige et rocy_lire_historique_litige sont réservées aux collaborateurs.
--   * preuves_litiges est privé (10 MiB, JPEG/PNG/WebP/PDF).
--   * la policy de dépôt existante couvre seulement les preuves de remboursement/retour.
--
-- Principe : aucune policy SELECT directe sur les tables métier n'est ajoutée.
-- Les acheteurs passent par des RPC limitées à auth.uid() = acheteur_id.
-- Les notes internes, données financières détaillées et identifiants du vendeur
-- ne sont pas renvoyés dans le dossier acheteur.

-- 1) Helpers étroits pour les policies Storage.
CREATE OR REPLACE FUNCTION public.rocy_acheteur_peut_deposer_preuve_litige(p_litige_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.rocy_litiges l
       WHERE l.id = p_litige_id
         AND l.acheteur_id = auth.uid()
         AND l.statut IN ('ouvert', 'en_examen')
     );
$function$;

CREATE OR REPLACE FUNCTION public.rocy_utilisateur_peut_lire_preuve_litige(
  p_litige_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.rocy_litiges l
       WHERE l.id = p_litige_id
         AND (
           l.acheteur_id = auth.uid()
           OR public.rocy_a_permission('litiges.lire')
           OR public.rocy_a_permission('litiges.instruire')
           OR public.rocy_a_permission('litiges.traiter')
         )
     );
$function$;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_peut_supprimer_preuve_litige(
  p_litige_id uuid,
  p_object_path text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, public, storage, pg_temp
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND p_object_path IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.rocy_litiges l
       WHERE l.id = p_litige_id
         AND l.acheteur_id = auth.uid()
     )
     AND NOT EXISTS (
       SELECT 1
       FROM public.rocy_litiges_instructions i
       WHERE i.litige_id = p_litige_id
         AND i.auteur_id = auth.uid()
         AND i.references_preuves @> jsonb_build_array(p_object_path)
     );
$function$;

REVOKE ALL ON FUNCTION public.rocy_acheteur_peut_deposer_preuve_litige(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_utilisateur_peut_lire_preuve_litige(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_acheteur_peut_supprimer_preuve_litige(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_peut_deposer_preuve_litige(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_utilisateur_peut_lire_preuve_litige(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_peut_supprimer_preuve_litige(uuid, text) TO authenticated;

-- 2) Liste limitée aux litiges dont l'utilisateur connecté est l'acheteur.
CREATE OR REPLACE FUNCTION public.rocy_acheteur_lister_mes_litiges()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT COALESCE(
    jsonb_agg(x.item ORDER BY x.created_at DESC),
    '[]'::jsonb
  )
  INTO v_result
  FROM (
    SELECT
      l.created_at,
      jsonb_build_object(
        'id', l.id,
        'commande_id', l.commande_id,
        'motif', l.motif,
        'description', l.description,
        'statut', l.statut,
        'created_at', l.created_at,
        'updated_at', l.updated_at,
        'nom_produit', c.nom_produit,
        'qty', c.qty,
        'montant_articles', c.montant_articles
      ) AS item
    FROM public.rocy_litiges l
    JOIN public.commandes c ON c.id = l.commande_id AND c.acheteur_id = v_uid
    WHERE l.acheteur_id = v_uid
    ORDER BY l.created_at DESC
    LIMIT 100
  ) x;

  RETURN v_result;
END;
$function$;

-- 3) Dossier acheteur expurgé : uniquement ses propres données,
-- ses compléments/preuves et les demandes de preuve qui lui sont adressées.
CREATE OR REPLACE FUNCTION public.rocy_acheteur_lire_mon_litige(p_litige_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_litige public.rocy_litiges%ROWTYPE;
  v_commande jsonb;
  v_instructions jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT *
  INTO v_litige
  FROM public.rocy_litiges
  WHERE id = p_litige_id
    AND acheteur_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dossier introuvable';
  END IF;

  SELECT jsonb_build_object(
    'id', c.id,
    'nom_produit', c.nom_produit,
    'qty', c.qty,
    'prix', c.prix,
    'montant_articles', c.montant_articles,
    'statut', c.statut,
    'date_commande', c.date_commande
  )
  INTO v_commande
  FROM public.commandes c
  WHERE c.id = v_litige.commande_id
    AND c.acheteur_id = v_uid;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', i.id,
        'type_action', i.type_action,
        'contenu', i.contenu,
        'created_at', i.created_at,
        'references_preuves',
          CASE WHEN i.auteur_id = v_uid
            THEN i.references_preuves
            ELSE '[]'::jsonb
          END,
        'auteur_type',
          CASE WHEN i.auteur_id = v_uid THEN 'acheteur' ELSE 'rocyinter' END
      )
      ORDER BY i.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_instructions
  FROM public.rocy_litiges_instructions i
  WHERE i.litige_id = p_litige_id
    AND (
      (i.auteur_id = v_uid AND i.type_action = 'complement')
      OR (
         i.auteur_id <> v_uid
         AND i.type_action = 'demande_preuve'
         AND (
           public.rocy_a_permission('litiges.lire')
           OR public.rocy_a_permission('litiges.instruire')
           OR public.rocy_a_permission('litiges.traiter')
         )
       )
    );

  RETURN jsonb_build_object(
    'litige', jsonb_build_object(
      'id', v_litige.id,
      'commande_id', v_litige.commande_id,
      'motif', v_litige.motif,
      'description', v_litige.description,
      'statut', v_litige.statut,
      'decision', v_litige.decision,
      'created_at', v_litige.created_at,
      'updated_at', v_litige.updated_at,
      'resolved_at', v_litige.resolved_at
    ),
    'commande', COALESCE(v_commande, '{}'::jsonb),
    'instructions', v_instructions
  );
END;
$function$;

-- 4) Dépôt d'une preuve acheteur. Le chemin doit être exactement :
--    <litige_uuid>/acheteur/<auth.uid()>/<nom_fichier_sûr>
-- Le fichier doit déjà exister dans le bucket privé, avec un MIME et un poids conformes.
CREATE OR REPLACE FUNCTION public.rocy_acheteur_ajouter_preuve_litige(
  p_litige_id uuid,
  p_contenu text,
  p_preuve_path text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public, storage, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_instruction_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_litige_id IS NULL THEN
    RAISE EXCEPTION 'Dossier invalide';
  END IF;
  IF p_contenu IS NULL OR length(btrim(p_contenu)) NOT BETWEEN 10 AND 5000 THEN
    RAISE EXCEPTION 'La description doit contenir entre 10 et 5000 caractères';
  END IF;
  IF p_preuve_path IS NULL OR length(p_preuve_path) > 500
     OR p_preuve_path !~ (
       '^' || p_litige_id::text || '/acheteur/' || v_uid::text || '/[A-Za-z0-9._-]{1,180}$'
     ) THEN
    RAISE EXCEPTION 'Chemin de preuve invalide';
  END IF;

  PERFORM 1
  FROM public.rocy_litiges l
  WHERE l.id = p_litige_id
    AND l.acheteur_id = v_uid
    AND l.statut IN ('ouvert', 'en_examen')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ce dossier ne vous appartient pas ou n''accepte plus de preuve';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM storage.objects o
    WHERE o.bucket_id = 'preuves_litiges'
      AND o.name = p_preuve_path
      AND o.owner_id = v_uid::text
      AND o.metadata->>'mimetype' IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
      AND COALESCE(NULLIF(o.metadata->>'size', '')::bigint, 0) BETWEEN 1 AND 10485760
  ) THEN
    RAISE EXCEPTION 'Le fichier doit être téléversé dans le stockage privé avant sa transmission';
  END IF;

  INSERT INTO public.rocy_litiges_instructions(
    litige_id, auteur_id, type_action, contenu, references_preuves
  )
  VALUES (
    p_litige_id, v_uid, 'complement', btrim(p_contenu),
    jsonb_build_array(p_preuve_path)
  )
  RETURNING id INTO v_instruction_id;

  INSERT INTO public.rocy_historique_administratif(
    acteur_id, action, resultat, details, source
  )
  VALUES (
    v_uid,
    'preuve_acheteur_litige_transmise',
    'preuve_privee_enregistree',
    jsonb_build_object(
      'litige_id', p_litige_id,
      'instruction_id', v_instruction_id,
      'preuve_path', p_preuve_path
    ),
    'rpc'
  );

  RETURN v_instruction_id;
END;
$function$;

-- 5) Les RPC acheteur sont exécutables uniquement par les utilisateurs connectés.
REVOKE ALL ON FUNCTION public.rocy_acheteur_lister_mes_litiges() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_acheteur_lire_mon_litige(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_acheteur_ajouter_preuve_litige(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_lister_mes_litiges() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_lire_mon_litige(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_ajouter_preuve_litige(uuid, text, text) TO authenticated;

-- 6) Storage : autoriser uniquement le propriétaire acheteur à déposer
--    dans son dossier actif ; lecture par cet acheteur et les collaborateurs
--    ayant une permission litiges ; suppression uniquement des fichiers orphelins.
DROP POLICY IF EXISTS preuves_litiges_depot_acheteur ON storage.objects;
CREATE POLICY preuves_litiges_depot_acheteur
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'preuves_litiges'
  AND array_length(storage.foldername(name), 1) = 3
  AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND (storage.foldername(name))[2] = 'acheteur'
  AND (storage.foldername(name))[3] = (SELECT auth.uid())::text
  AND public.rocy_acheteur_peut_deposer_preuve_litige(
    CASE
      WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN ((storage.foldername(name))[1])::uuid
      ELSE NULL
    END
  )
);

DROP POLICY IF EXISTS preuves_litiges_lecture_acheteur_et_admin ON storage.objects;
CREATE POLICY preuves_litiges_lecture_acheteur_et_admin
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'preuves_litiges'
  AND array_length(storage.foldername(name), 1) = 3
  AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND (storage.foldername(name))[2] = 'acheteur'
  AND (storage.foldername(name))[3] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND owner_id = (storage.foldername(name))[3]
  AND public.rocy_utilisateur_peut_lire_preuve_litige(
    CASE
      WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN ((storage.foldername(name))[1])::uuid
      ELSE NULL
    END
  )
);

DROP POLICY IF EXISTS preuves_litiges_suppression_acheteur_orpheline ON storage.objects;
CREATE POLICY preuves_litiges_suppression_acheteur_orpheline
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'preuves_litiges'
  AND array_length(storage.foldername(name), 1) = 3
  AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND (storage.foldername(name))[2] = 'acheteur'
  AND (storage.foldername(name))[3] = (SELECT auth.uid())::text
  AND owner_id = (SELECT auth.uid())::text
  AND public.rocy_acheteur_peut_supprimer_preuve_litige(
    CASE
      WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN ((storage.foldername(name))[1])::uuid
      ELSE NULL
    END,
    name
  )
);

-- 7) Contrôles de revue à effectuer sur une branche Supabase de développement :
--   - utilisateur A : liste uniquement ses litiges ; lecture d'un UUID appartenant à B refusée.
--   - utilisateur B : même test croisé, sans fuite d'existence ou de données.
--   - acheteur A : upload refusé sur litige de B, sur litige fermé, ou dossier inexistant.
--   - acheteur A : upload autorisé seulement sous <litige>/acheteur/<A>/...
--   - lecture d'une preuve : autorisée pour l'acheteur propriétaire et les collaborateurs
--     litiges habilités ; refusée pour tout autre compte connecté.
--   - suppression : possible uniquement si la preuve n'a été référencée dans aucune instruction.
--   - après clôture : lecture conservée, nouveau dépôt refusé.
--   - vérifier que le dossier acheteur n'expose aucune note_enquete, preuve_examinee,
--     rapport_final, donnée financière de règlement ou identifiant du vendeur.


-- 8) Suivi acheteur du règlement : lecture strictement limitée à son propre litige.
-- Seuls le montant destiné à l'acheteur, l'état de remboursement,
-- l'obligation de retour et l'état de réception du retour sont exposés.
-- Aucune référence, preuve, donnée vendeur, retenue, commission ou note interne.
CREATE OR REPLACE FUNCTION public.rocy_acheteur_consulter_suivi_reglement_litige(
  p_litige_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_litige_id IS NULL THEN
    RAISE EXCEPTION 'Identifiant du litige obligatoire';
  END IF;

  SELECT jsonb_build_object(
    'remboursement_montant',
      CASE WHEN r.remboursement_acheteur > 0
        THEN r.remboursement_acheteur ELSE NULL END,
    'remboursement_statut', r.remboursement_statut,
    'retour_requis', r.retour_marchandise,
    'retour_statut', r.retour_statut,
    'updated_at', r.updated_at
  )
  INTO v_result
  FROM public.rocy_litiges l
  JOIN public.commandes c
    ON c.id = l.commande_id
   AND c.acheteur_id = v_uid
   AND c.vendeur_id = l.vendeur_id
  JOIN public.rocy_reglements_litiges r
    ON r.litige_id = l.id
   AND r.commande_id = l.commande_id
   AND r.transaction_id = l.transaction_id
   AND r.acheteur_id = v_uid
   AND r.vendeur_id = c.vendeur_id
  WHERE l.id = p_litige_id
    AND l.acheteur_id = v_uid
  LIMIT 1;

  -- NULL signifie qu'aucun règlement consultable n'est encore associé.
  -- Ne pas révéler si un dossier appartenant à un autre compte existe.
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_acheteur_consulter_suivi_reglement_litige(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_consulter_suivi_reglement_litige(uuid) TO authenticated;

-- Tests obligatoires en environnement de développement avant toute production :
--   * A litige de A : seul le montant de remboursement acheteur et les états autorisés sortent.
--   * A litige de B : retourne NULL, sans révéler l'existence du dossier.
--   * Un dossier sans règlement associé : retourne NULL sans erreur.
--   * Vérifier qu'aucune référence, preuve/path, note interne, retenue,
--     commission, montant vendeur ou donnée de transaction ne sort du JSON.
--   * Vérifier les trois états remboursement et les trois états de retour.
--   * Confirmer que l'exécution de cette RPC ne modifie aucune ligne.
