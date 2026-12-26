-- Stories ROCYINTER : publication réservée aux vendeurs PRO actifs et à l'équipe annonces autorisée.
-- Durée de vie publique : 24 heures. Les médias sont stockés dans un bucket public dédié.

CREATE TABLE IF NOT EXISTS public.rocy_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auteur_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  est_rocyinter boolean NOT NULL DEFAULT false,
  type_contenu text NOT NULL CHECK (type_contenu IN ('texte','image','video')),
  texte text,
  media_path text,
  media_type text,
  statut text NOT NULL DEFAULT 'publie' CHECK (statut IN ('publie','supprime')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  CONSTRAINT rocy_stories_contenu_valide CHECK (
    (type_contenu='texte' AND length(btrim(COALESCE(texte,''))) BETWEEN 1 AND 500 AND media_path IS NULL)
    OR (type_contenu='image' AND media_path IS NOT NULL AND media_type LIKE 'image/%')
    OR (type_contenu='video' AND media_path IS NOT NULL AND media_type LIKE 'video/%')
  )
);

CREATE INDEX IF NOT EXISTS rocy_stories_public_idx
ON public.rocy_stories (expires_at DESC, created_at DESC)
WHERE statut='publie';

ALTER TABLE public.rocy_stories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rocy_stories_public_lire ON public.rocy_stories;
CREATE POLICY rocy_stories_public_lire ON public.rocy_stories
FOR SELECT TO anon, authenticated
USING (statut='publie' AND expires_at>now());

REVOKE ALL ON public.rocy_stories FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.rocy_story_peut_publier()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
  a jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  a := public.rocy_mes_acces();
  IF COALESCE((a->>'est_admin_principal')::boolean,false) THEN RETURN true; END IF;
  IF COALESCE((a->>'connecte')::boolean,false)=false
     OR COALESCE((a->>'actif')::boolean,false)=false
     OR COALESCE((a->>'compte_bloque')::boolean,true) THEN
    RETURN false;
  END IF;
  IF a->>'role'='gestionnaire_annonces'
     AND (
       COALESCE((a->'permissions'->>'produits.lire')::boolean,false)
       OR COALESCE((a->'permissions'->>'produits.valider')::boolean,false)
       OR COALESCE((a->'permissions'->>'produits.refuser')::boolean,false)
     ) THEN
    RETURN true;
  END IF;
  RETURN a->>'role'='vendeur' AND public.rocy_pro_est_actif(auth.uid());
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_story_peut_publier() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_story_peut_publier() TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_story_creer(
  p_type_contenu text,
  p_texte text DEFAULT NULL,
  p_media_path text DEFAULT NULL,
  p_media_type text DEFAULT NULL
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
    RAISE EXCEPTION 'La publication de stories est réservée aux vendeurs PRO actifs et à l’équipe ROCYINTER autorisée.';
  END IF;
  IF p_type_contenu NOT IN ('texte','image','video') THEN
    RAISE EXCEPTION 'Type de story invalide.';
  END IF;
  IF p_type_contenu='texte' THEN
    IF length(btrim(COALESCE(p_texte,''))) NOT BETWEEN 1 AND 500 OR p_media_path IS NOT NULL THEN
      RAISE EXCEPTION 'Une story texte doit contenir de 1 à 500 caractères.';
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
    IF length(COALESCE(p_texte,''))>500 THEN RAISE EXCEPTION 'Le texte est limité à 500 caractères.'; END IF;
  END IF;
  v_admin := COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR (public.rocy_mes_acces()->>'role'='gestionnaire_annonces');
  INSERT INTO public.rocy_stories(auteur_id,est_rocyinter,type_contenu,texte,media_path,media_type,expires_at)
  VALUES(v_uid,v_admin,p_type_contenu,NULLIF(btrim(p_texte),''),p_media_path,p_media_type,now()+interval '24 hours')
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_story_lister_accueil()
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
  expires_at timestamptz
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
    s.est_rocyinter,s.type_contenu,s.texte,s.media_path,s.media_type,s.created_at,s.expires_at
  FROM public.rocy_stories s
  LEFT JOIN public.profils p ON p.id=s.auteur_id
  WHERE s.statut='publie' AND s.expires_at>now()
  ORDER BY s.created_at DESC;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_story_supprimer(p_story_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_story public.rocy_stories%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  SELECT * INTO v_story FROM public.rocy_stories WHERE id=p_story_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_story.auteur_id<>auth.uid() AND NOT public.rocy_story_peut_publier() THEN
    RAISE EXCEPTION 'Action non autorisée.';
  END IF;
  UPDATE public.rocy_stories SET statut='supprime' WHERE id=p_story_id;
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_story_creer(text,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.rocy_story_lister_accueil() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rocy_story_supprimer(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_story_creer(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_story_lister_accueil() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_story_supprimer(uuid) TO authenticated;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('rocy-stories','rocy-stories',true,52428800,
 ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
ON CONFLICT(id) DO UPDATE SET public=true,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS rocy_stories_media_upload ON storage.objects;
CREATE POLICY rocy_stories_media_upload ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
 bucket_id='rocy-stories'
 AND (storage.foldername(name))[1]=auth.uid()::text
 AND public.rocy_story_peut_publier()
);

DROP POLICY IF EXISTS rocy_stories_media_delete ON storage.objects;
CREATE POLICY rocy_stories_media_delete ON storage.objects
FOR DELETE TO authenticated
USING (
 bucket_id='rocy-stories'
 AND (
   (storage.foldername(name))[1]=auth.uid()::text
   OR public.rocy_story_peut_publier()
 )
);

COMMENT ON TABLE public.rocy_stories IS 'Stories publiques de 24 heures : vendeurs PRO actifs et équipe ROCYINTER autorisée.';
COMMENT ON FUNCTION public.rocy_story_peut_publier() IS 'Autorise la publication story uniquement aux vendeurs PRO actifs, admin principal et gestionnaire annonces autorisé.';
