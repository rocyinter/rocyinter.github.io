-- Styles de stories : fond coloré pour les stories texte et extrait musical de 30 secondes pour les photos.
ALTER TABLE public.rocy_stories
  ADD COLUMN IF NOT EXISTS couleur_fond text NOT NULL DEFAULT '#123b5d',
  ADD COLUMN IF NOT EXISTS musique_path text,
  ADD COLUMN IF NOT EXISTS musique_debut numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS musique_duree integer NOT NULL DEFAULT 30;

ALTER TABLE public.rocy_stories
  DROP CONSTRAINT IF EXISTS rocy_stories_couleur_valide;
ALTER TABLE public.rocy_stories
  ADD CONSTRAINT rocy_stories_couleur_valide
  CHECK (couleur_fond ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.rocy_stories
  DROP CONSTRAINT IF EXISTS rocy_stories_musique_valide;
ALTER TABLE public.rocy_stories
  ADD CONSTRAINT rocy_stories_musique_valide
  CHECK (
    (musique_path IS NULL AND musique_debut=0 AND musique_duree=30)
    OR
    (type_contenu='image' AND musique_path IS NOT NULL
      AND musique_debut>=0 AND musique_debut<=86400 AND musique_duree BETWEEN 1 AND 30)
  );

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('rocy-stories','rocy-stories',true,52428800,
 ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime',
       'audio/mpeg','audio/mp3','audio/mp4','audio/aac','audio/wav','audio/x-wav','audio/ogg','audio/webm','audio/flac'])
ON CONFLICT(id) DO UPDATE SET
 public=true,
 file_size_limit=EXCLUDED.file_size_limit,
 allowed_mime_types=EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.rocy_story_creer_avec_style(
  p_type_contenu text,
  p_texte text,
  p_media_path text,
  p_media_type text,
  p_couleur_fond text,
  p_musique_path text,
  p_musique_debut numeric,
  p_musique_duree integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.rocy_story_peut_publier() THEN
    RAISE EXCEPTION 'La publication de stories n’est pas autorisée pour ce compte.';
  END IF;
  IF p_type_contenu NOT IN ('texte','image','video') THEN
    RAISE EXCEPTION 'Type de story invalide.';
  END IF;
  IF COALESCE(p_couleur_fond,'') !~ '^#[0-9A-Fa-f]{6}$' THEN
    RAISE EXCEPTION 'Couleur de fond invalide.';
  END IF;
  IF p_type_contenu='texte' THEN
    IF length(btrim(COALESCE(p_texte,''))) NOT BETWEEN 1 AND 500
       OR p_media_path IS NOT NULL OR p_musique_path IS NOT NULL THEN
      RAISE EXCEPTION 'Contenu de story texte invalide.';
    END IF;
  ELSE
    IF p_media_path IS NULL OR p_media_path NOT LIKE v_uid::text || '/%' THEN
      RAISE EXCEPTION 'Fichier média invalide.';
    END IF;
    IF p_type_contenu='image' AND COALESCE(p_media_type,'') NOT LIKE 'image/%' THEN
      RAISE EXCEPTION 'Format image invalide.';
    END IF;
    IF p_type_contenu='video' AND COALESCE(p_media_type,'') NOT LIKE 'video/%' THEN
      RAISE EXCEPTION 'Format vidéo invalide.';
    END IF;
    IF length(COALESCE(p_texte,''))>500 THEN
      RAISE EXCEPTION 'Le texte est limité à 500 caractères.';
    END IF;
  END IF;
  IF p_musique_path IS NOT NULL THEN
    IF p_type_contenu<>'image'
       OR p_musique_path NOT LIKE v_uid::text || '/%'
       OR COALESCE(p_musique_debut,-1)<0
       OR p_musique_debut>86400
       OR COALESCE(p_musique_duree,0)<1 OR p_musique_duree>30 THEN
      RAISE EXCEPTION 'La musique est autorisée uniquement sur une photo, avec un passage valide.';
    END IF;
  ELSIF COALESCE(p_musique_debut,0)<>0 THEN
    RAISE EXCEPTION 'Aucun début musical ne peut être défini sans musique.';
  END IF;
  v_admin := COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR (public.rocy_mes_acces()->>'role'='gestionnaire_annonces');
  INSERT INTO public.rocy_stories(
    auteur_id,est_rocyinter,type_contenu,texte,media_path,media_type,
    couleur_fond,musique_path,musique_debut,musique_duree,expires_at
  )
  VALUES(
    v_uid,v_admin,p_type_contenu,NULLIF(btrim(p_texte),''),p_media_path,p_media_type,
    CASE WHEN p_type_contenu='texte' THEN p_couleur_fond ELSE '#123b5d' END,
    p_musique_path,COALESCE(p_musique_debut,0),CASE WHEN p_musique_path IS NULL THEN 30 ELSE p_musique_duree END,now()+interval '24 hours'
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_story_creer_avec_style(text,text,text,text,text,text,numeric,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_story_creer_avec_style(text,text,text,text,text,text,numeric,integer) TO authenticated;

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
  created_at timestamptz,
  expires_at timestamptz,
  couleur_fond text,
  musique_path text,
  musique_debut numeric,
  musique_duree integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
  SELECT s.id,s.auteur_id,
    CASE WHEN s.est_rocyinter THEN 'ROCYINTER'
      ELSE COALESCE(NULLIF(p.nom_entreprise,''),NULLIF(p.nom_complet,''),NULLIF(p.nom,''),'Vendeur ROCYINTER') END,
    CASE WHEN s.est_rocyinter THEN NULL ELSE p.photo_profil END,
    s.est_rocyinter,s.type_contenu,s.texte,s.media_path,s.media_type,s.created_at,s.expires_at,
    s.couleur_fond,s.musique_path,s.musique_debut,s.musique_duree
  FROM public.rocy_stories s
  LEFT JOIN public.profils p ON p.id=s.auteur_id
  WHERE s.statut='publie' AND s.expires_at>now()
  ORDER BY s.created_at DESC;
$function$;
REVOKE ALL ON FUNCTION public.rocy_story_lister_accueil() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rocy_story_lister_accueil() TO anon,authenticated;

COMMENT ON COLUMN public.rocy_stories.couleur_fond IS 'Couleur hexadécimale de fond pour les stories texte.';
COMMENT ON COLUMN public.rocy_stories.musique_path IS 'Fichier audio facultatif associé à une story photo.';
COMMENT ON COLUMN public.rocy_stories.musique_debut IS 'Position de départ en secondes de l’extrait musical.';
COMMENT ON COLUMN public.rocy_stories.musique_duree IS 'Durée de lecture de l’extrait musical, limitée à 30 secondes.';
