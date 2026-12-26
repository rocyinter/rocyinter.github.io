-- Optimiser les clés étrangères et supprimer le chevauchement des politiques SELECT du carrousel.
-- Le rôle anon voit uniquement les publications actives ; authenticated voit les publications actives
-- et les publications inactives lorsqu'il dispose de la permission de gestion.

CREATE INDEX IF NOT EXISTS idx_commandes_archivee_admin_par
  ON public.commandes (archivee_admin_par);

CREATE INDEX IF NOT EXISTS idx_rocy_carrousel_publicites_created_by
  ON public.rocy_carrousel_publicites (created_by);

CREATE INDEX IF NOT EXISTS idx_rocy_stories_auteur_id
  ON public.rocy_stories (auteur_id);

CREATE INDEX IF NOT EXISTS idx_rocy_story_vues_lecteur_id
  ON public.rocy_story_vues (lecteur_id);

CREATE OR REPLACE FUNCTION public.rocy_peut_gerer_publicites()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT public.rocy_a_permission('gestion_publicites');
$function$;

DROP POLICY IF EXISTS "Carrousel actif visible publiquement"
  ON public.rocy_carrousel_publicites;
DROP POLICY IF EXISTS "Gestion carrousel par autorisation"
  ON public.rocy_carrousel_publicites;

CREATE POLICY "Carrousel actif visible anon"
  ON public.rocy_carrousel_publicites
  FOR SELECT
  TO anon
  USING (
    actif = true
    AND debut_affichage <= now()
    AND (fin_affichage IS NULL OR fin_affichage > now())
  );

CREATE POLICY "Carrousel actif ou gestion autorisee"
  ON public.rocy_carrousel_publicites
  FOR SELECT
  TO authenticated
  USING (
    (
      actif = true
      AND debut_affichage <= now()
      AND (fin_affichage IS NULL OR fin_affichage > now())
    )
    OR public.rocy_peut_gerer_publicites()
  );

CREATE POLICY "Gestion carrousel insertion"
  ON public.rocy_carrousel_publicites
  FOR INSERT
  TO authenticated
  WITH CHECK (public.rocy_peut_gerer_publicites());

CREATE POLICY "Gestion carrousel modification"
  ON public.rocy_carrousel_publicites
  FOR UPDATE
  TO authenticated
  USING (public.rocy_peut_gerer_publicites())
  WITH CHECK (public.rocy_peut_gerer_publicites());

CREATE POLICY "Gestion carrousel suppression"
  ON public.rocy_carrousel_publicites
  FOR DELETE
  TO authenticated
  USING (public.rocy_peut_gerer_publicites());

NOTIFY pgrst, 'reload schema';
