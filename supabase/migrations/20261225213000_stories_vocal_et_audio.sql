-- Stories vocales : type audio natif et formats audio acceptés dans le bucket.
ALTER TABLE public.rocy_stories DROP CONSTRAINT IF EXISTS rocy_stories_contenu_valide;
ALTER TABLE public.rocy_stories DROP CONSTRAINT IF EXISTS rocy_stories_type_contenu_check;

ALTER TABLE public.rocy_stories
  ADD CONSTRAINT rocy_stories_type_contenu_check
  CHECK (type_contenu IN ('texte','image','video','vocal'));

ALTER TABLE public.rocy_stories
  ADD CONSTRAINT rocy_stories_contenu_valide CHECK (
    (type_contenu='texte'
      AND length(btrim(COALESCE(texte,''))) BETWEEN 1 AND 500
      AND media_path IS NULL)
    OR (type_contenu='image'
      AND media_path IS NOT NULL
      AND media_type LIKE 'image/%')
    OR (type_contenu='video'
      AND media_path IS NOT NULL
      AND media_type LIKE 'video/%')
    OR (type_contenu='vocal'
      AND media_path IS NOT NULL
      AND media_type LIKE 'audio/%'
      AND musique_path IS NULL)
  );

CREATE OR REPLACE FUNCTION public.rocy_story_creer(
 p_type_contenu text,
 p_texte text DEFAULT NULL,
 p_media_path text DEFAULT NULL,
 p_media_type text DEFAULT NULL,
 p_couleur_fond text DEFAULT NULL,
 p_musique_path text DEFAULT NULL,
 p_musique_type text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
 v_uid uuid:=auth.uid();
 v_admin boolean;
 v_id uuid;
BEGIN
 IF v_uid IS NULL OR NOT public.rocy_story_peut_publier() THEN
  RAISE EXCEPTION 'Publication non autorisée.';
 END IF;
 IF p_type_contenu NOT IN ('texte','image','video','vocal') THEN
  RAISE EXCEPTION 'Type de story invalide.';
 END IF;

 IF p_type_contenu='texte' THEN
  IF length(btrim(COALESCE(p_texte,''))) NOT BETWEEN 1 AND 500
     OR p_media_path IS NOT NULL OR p_musique_path IS NOT NULL THEN
   RAISE EXCEPTION 'Story texte invalide.';
  END IF;
  IF p_couleur_fond IS NOT NULL AND p_couleur_fond !~ '^#[0-9A-Fa-f]{6}$' THEN
   RAISE EXCEPTION 'Couleur invalide.';
  END IF;
 ELSIF p_type_contenu='vocal' THEN
  IF p_media_path IS NULL OR p_media_path NOT LIKE v_uid::text||'/%'
     OR COALESCE(p_media_type,'') NOT LIKE 'audio/%'
     OR p_musique_path IS NOT NULL OR p_musique_type IS NOT NULL
     OR p_couleur_fond IS NOT NULL THEN
   RAISE EXCEPTION 'Message vocal invalide.';
  END IF;
  IF length(COALESCE(p_texte,''))>500 THEN
   RAISE EXCEPTION 'Texte limité à 500 caractères.';
  END IF;
 ELSE
  IF p_media_path IS NULL OR p_media_path NOT LIKE v_uid::text||'/%' THEN
   RAISE EXCEPTION 'Fichier média invalide.';
  END IF;
  IF p_type_contenu='image' AND COALESCE(p_media_type,'') NOT LIKE 'image/%' THEN
   RAISE EXCEPTION 'Format image invalide.';
  END IF;
  IF p_type_contenu='video' AND (COALESCE(p_media_type,'') NOT LIKE 'video/%' OR p_musique_path IS NOT NULL) THEN
   RAISE EXCEPTION 'Format vidéo invalide.';
  END IF;
  IF length(COALESCE(p_texte,''))>500 THEN
   RAISE EXCEPTION 'Texte limité à 500 caractères.';
  END IF;
  IF p_couleur_fond IS NOT NULL THEN
   RAISE EXCEPTION 'Couleur réservée aux stories texte.';
  END IF;
  IF p_musique_path IS NOT NULL AND
     (p_type_contenu<>'image' OR p_musique_path NOT LIKE v_uid::text||'/%' OR p_musique_type<>'audio/wav') THEN
   RAISE EXCEPTION 'Musique invalide.';
  END IF;
 END IF;

 v_admin:=COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
          OR public.rocy_mes_acces()->>'role'='gestionnaire_annonces';
 INSERT INTO public.rocy_stories(
  auteur_id,est_rocyinter,type_contenu,texte,media_path,media_type,
  couleur_fond,musique_path,musique_type,expires_at
 ) VALUES (
  v_uid,v_admin,p_type_contenu,NULLIF(btrim(p_texte),''),p_media_path,p_media_type,
  CASE WHEN p_type_contenu='texte' THEN COALESCE(p_couleur_fond,'#123b5d') END,
  p_musique_path,p_musique_type,now()+interval '24 hours'
 ) RETURNING id INTO v_id;
 RETURN v_id;
END
$function$;

UPDATE storage.buckets
SET allowed_mime_types = ARRAY(
 SELECT DISTINCT mime
 FROM unnest(COALESCE(allowed_mime_types,ARRAY[]::text[]) ||
   ARRAY['audio/wav','audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/aac']::text[]) AS mime
 ORDER BY mime
)
WHERE id='rocy-stories';
