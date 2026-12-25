CREATE TABLE IF NOT EXISTS public.rocy_story_vues (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 story_id uuid NOT NULL REFERENCES public.rocy_stories(id) ON DELETE CASCADE,
 lecteur_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 viewed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(story_id,lecteur_id)
);
CREATE INDEX IF NOT EXISTS rocy_story_vues_story_idx ON public.rocy_story_vues(story_id,viewed_at DESC);
ALTER TABLE public.rocy_story_vues ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rocy_story_vues FROM anon,authenticated;
CREATE OR REPLACE FUNCTION public.rocy_story_marquer_vue(p_story_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp' AS $$
DECLARE v_uid uuid:=auth.uid();
BEGIN
 IF v_uid IS NULL THEN RETURN; END IF;
 INSERT INTO public.rocy_story_vues(story_id,lecteur_id)
 SELECT s.id,v_uid FROM public.rocy_stories s
 WHERE s.id=p_story_id AND s.statut='publie' AND s.expires_at>now() AND s.auteur_id<>v_uid
 ON CONFLICT(story_id,lecteur_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.rocy_story_marquer_vue(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_story_marquer_vue(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.rocy_story_mes_vues(p_story_id uuid)
RETURNS TABLE(total bigint,lecteur_id uuid,lecteur_nom text,lecteur_role text,viewed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.rocy_stories s WHERE s.id=p_story_id AND s.auteur_id=auth.uid()) THEN
  RAISE EXCEPTION 'Vous ne pouvez consulter que les vues de vos propres stories.';
 END IF;
 RETURN QUERY
 SELECT count(*) OVER()::bigint,
  v.lecteur_id,
  COALESCE(NULLIF(p.nom_complet,''),NULLIF(p.nom,''),'Utilisateur ROCYINTER'),
  CASE WHEN lower(COALESCE(p.role,''))='vendeur' OR lower(COALESCE(p.type_compte,''))='vendeur' THEN 'vendeur' ELSE 'acheteur' END,
  v.viewed_at
 FROM public.rocy_story_vues v LEFT JOIN public.profils p ON p.id=v.lecteur_id
 WHERE v.story_id=p_story_id ORDER BY v.viewed_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.rocy_story_mes_vues(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_story_mes_vues(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.rocy_story_supprimer(p_story_id uuid)
RETURNS TABLE(media_path text,musique_path text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise.'; END IF;
 RETURN QUERY
 UPDATE public.rocy_stories s SET statut='supprime'
 WHERE s.id=p_story_id AND s.auteur_id=auth.uid()
 RETURNING s.media_path,s.musique_path;
 IF NOT FOUND THEN RAISE EXCEPTION 'Story introuvable ou vous n’êtes pas son auteur.'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.rocy_story_supprimer(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_story_supprimer(uuid) TO authenticated;
