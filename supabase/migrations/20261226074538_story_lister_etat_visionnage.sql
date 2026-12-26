-- Expose l'état de lecture de chaque story pour distinguer les groupes entièrement visionnés.
DROP FUNCTION IF EXISTS public.rocy_story_lister_accueil();

CREATE FUNCTION public.rocy_story_lister_accueil()
RETURNS TABLE(
  id uuid,
  auteur_id uuid,
  auteur_nom text,
  auteur_photo text,
  est_rocyinter boolean,
  type_contenu text,
  texte text,
  media_path text,
  media_type text,
  couleur_fond text,
  musique_path text,
  musique_type text,
  created_at timestamptz,
  expires_at timestamptz,
  deja_vue boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
  SELECT
    s.id,
    s.auteur_id,
    CASE WHEN s.est_rocyinter THEN 'ROCYINTER'
      ELSE COALESCE(NULLIF(p.nom_entreprise,''),NULLIF(p.nom_complet,''),NULLIF(p.nom,''),'Vendeur ROCYINTER')
    END,
    CASE WHEN s.est_rocyinter THEN NULL ELSE p.photo_profil END,
    s.est_rocyinter,
    s.type_contenu,
    s.texte,
    s.media_path,
    s.media_type,
    s.couleur_fond,
    s.musique_path,
    s.musique_type,
    s.created_at,
    s.expires_at,
    CASE
      WHEN auth.uid() IS NOT NULL AND auth.uid() <> s.auteur_id THEN EXISTS (
        SELECT 1
        FROM public.rocy_story_vues v
        WHERE v.story_id = s.id AND v.lecteur_id = auth.uid()
      )
      ELSE false
    END
  FROM public.rocy_stories s
  LEFT JOIN public.profils p ON p.id = s.auteur_id
  WHERE s.statut = 'publie' AND s.expires_at > now()
  ORDER BY s.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.rocy_story_lister_accueil() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rocy_story_lister_accueil() TO anon, authenticated;
