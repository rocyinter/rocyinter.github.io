ALTER TABLE public.rocy_stories
 ADD COLUMN IF NOT EXISTS couleur_fond text,
 ADD COLUMN IF NOT EXISTS musique_path text,
 ADD COLUMN IF NOT EXISTS musique_type text;
DO $$ BEGIN
 ALTER TABLE public.rocy_stories ADD CONSTRAINT rocy_stories_couleur_fond_hex_chk CHECK (couleur_fond IS NULL OR couleur_fond ~ '^#[0-9A-Fa-f]{6}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DROP FUNCTION IF EXISTS public.rocy_story_creer(text,text,text,text);
CREATE FUNCTION public.rocy_story_creer(
 p_type_contenu text,p_texte text DEFAULT NULL,p_media_path text DEFAULT NULL,p_media_type text DEFAULT NULL,
 p_couleur_fond text DEFAULT NULL,p_musique_path text DEFAULT NULL,p_musique_type text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp' AS $$
DECLARE v_uid uuid:=auth.uid(); v_admin boolean; v_id uuid;
BEGIN
 IF v_uid IS NULL OR NOT public.rocy_story_peut_publier() THEN RAISE EXCEPTION 'Publication non autorisée.'; END IF;
 IF p_type_contenu NOT IN ('texte','image','video') THEN RAISE EXCEPTION 'Type de story invalide.'; END IF;
 IF p_type_contenu='texte' THEN
  IF length(btrim(COALESCE(p_texte,''))) NOT BETWEEN 1 AND 500 OR p_media_path IS NOT NULL OR p_musique_path IS NOT NULL THEN RAISE EXCEPTION 'Story texte invalide.'; END IF;
  IF p_couleur_fond IS NOT NULL AND p_couleur_fond !~ '^#[0-9A-Fa-f]{6}$' THEN RAISE EXCEPTION 'Couleur invalide.'; END IF;
 ELSE
  IF p_media_path IS NULL OR p_media_path NOT LIKE v_uid::text||'/%' THEN RAISE EXCEPTION 'Fichier média invalide.'; END IF;
  IF p_type_contenu='image' AND COALESCE(p_media_type,'') NOT LIKE 'image/%' THEN RAISE EXCEPTION 'Format image invalide.'; END IF;
  IF p_type_contenu='video' AND (COALESCE(p_media_type,'') NOT LIKE 'video/%' OR p_musique_path IS NOT NULL) THEN RAISE EXCEPTION 'Format vidéo invalide.'; END IF;
  IF length(COALESCE(p_texte,''))>500 THEN RAISE EXCEPTION 'Texte limité à 500 caractères.'; END IF;
  IF p_couleur_fond IS NOT NULL THEN RAISE EXCEPTION 'Couleur réservée aux stories texte.'; END IF;
  IF p_musique_path IS NOT NULL AND (p_type_contenu<>'image' OR p_musique_path NOT LIKE v_uid::text||'/%' OR p_musique_type<>'audio/wav') THEN RAISE EXCEPTION 'Musique invalide.'; END IF;
 END IF;
 v_admin:=COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false) OR public.rocy_mes_acces()->>'role'='gestionnaire_annonces';
 INSERT INTO public.rocy_stories(auteur_id,est_rocyinter,type_contenu,texte,media_path,media_type,couleur_fond,musique_path,musique_type,expires_at)
 VALUES(v_uid,v_admin,p_type_contenu,NULLIF(btrim(p_texte),''),p_media_path,p_media_type,
 CASE WHEN p_type_contenu='texte' THEN COALESCE(p_couleur_fond,'#123b5d') END,p_musique_path,p_musique_type,now()+interval '24 hours')
 RETURNING id INTO v_id; RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.rocy_story_creer(text,text,text,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_story_creer(text,text,text,text,text,text,text) TO authenticated;
DROP FUNCTION IF EXISTS public.rocy_story_lister_accueil();
CREATE FUNCTION public.rocy_story_lister_accueil()
RETURNS TABLE(id uuid,auteur_id uuid,auteur_nom text,auteur_photo text,est_rocyinter boolean,type_contenu text,texte text,media_path text,media_type text,couleur_fond text,musique_path text,musique_type text,created_at timestamptz,expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp' AS $$
 SELECT s.id,s.auteur_id,
 CASE WHEN s.est_rocyinter THEN 'ROCYINTER' ELSE COALESCE(NULLIF(p.nom_entreprise,''),NULLIF(p.nom_complet,''),NULLIF(p.nom,''),'Vendeur ROCYINTER') END,
 CASE WHEN s.est_rocyinter THEN NULL ELSE p.photo_profil END,
 s.est_rocyinter,s.type_contenu,s.texte,s.media_path,s.media_type,s.couleur_fond,s.musique_path,s.musique_type,s.created_at,s.expires_at
 FROM public.rocy_stories s LEFT JOIN public.profils p ON p.id=s.auteur_id
 WHERE s.statut='publie' AND s.expires_at>now() ORDER BY s.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.rocy_story_lister_accueil() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rocy_story_lister_accueil() TO anon,authenticated;
COMMENT ON COLUMN public.rocy_stories.musique_path IS 'Clip musical WAV de 30 secondes maximum associé à une story image.';
