-- Carrousel éditorial et publicitaire ROCYINTER
CREATE TABLE IF NOT EXISTS public.rocy_carrousel_publicites (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 type text NOT NULL CHECK (type IN ('image','texte')),
 titre text NOT NULL DEFAULT '',
 texte text NOT NULL DEFAULT '',
 image_url text,
 couleur_fond text NOT NULL DEFAULT 'linear-gradient(118deg,#101C2C 0%,#123B5D 72%,#1B526A 100%)',
 bouton_texte text,
 url_cible text,
 actif boolean NOT NULL DEFAULT false,
 debut_affichage timestamptz NOT NULL DEFAULT now(),
 fin_affichage timestamptz,
 ordre integer NOT NULL DEFAULT 0,
 created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT rocy_carrousel_image_requise CHECK (type <> 'image' OR image_url IS NOT NULL),
 CONSTRAINT rocy_carrousel_dates_valides CHECK (fin_affichage IS NULL OR fin_affichage > debut_affichage),
 CONSTRAINT rocy_carrousel_url_valide CHECK (url_cible IS NULL OR url_cible ~* '^https?://|^/')
);
CREATE INDEX IF NOT EXISTS rocy_carrousel_publicites_public_idx
 ON public.rocy_carrousel_publicites (actif,debut_affichage,fin_affichage,ordre,created_at DESC);
ALTER TABLE public.rocy_carrousel_publicites ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.rocy_peut_gerer_publicites()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
 SELECT auth.uid() = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid
 OR EXISTS (
   SELECT 1 FROM public.rocy_collaborateurs c
   WHERE c.user_id = auth.uid()
     AND c.actif = true
     AND COALESCE((c.permissions ->> 'gestion_publicites')::boolean,false) = true
 );
$$;
REVOKE ALL ON FUNCTION public.rocy_peut_gerer_publicites() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_peut_gerer_publicites() TO authenticated;

DROP POLICY IF EXISTS "Carrousel actif visible publiquement" ON public.rocy_carrousel_publicites;
CREATE POLICY "Carrousel actif visible publiquement"
 ON public.rocy_carrousel_publicites FOR SELECT TO anon,authenticated
 USING (actif = true AND debut_affichage <= now() AND (fin_affichage IS NULL OR fin_affichage > now()));
DROP POLICY IF EXISTS "Gestion carrousel par autorisation" ON public.rocy_carrousel_publicites;
CREATE POLICY "Gestion carrousel par autorisation"
 ON public.rocy_carrousel_publicites FOR ALL TO authenticated
 USING (public.rocy_peut_gerer_publicites())
 WITH CHECK (public.rocy_peut_gerer_publicites());

GRANT SELECT ON public.rocy_carrousel_publicites TO anon,authenticated;
GRANT INSERT,UPDATE,DELETE ON public.rocy_carrousel_publicites TO authenticated;

-- Espace de stockage public pour les visuels du carrousel.
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('rocy-publicites','rocy-publicites',true,6291456,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=true,file_size_limit=6291456,allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp'];
DROP POLICY IF EXISTS "Visuels publicitaires visibles" ON storage.objects;
CREATE POLICY "Visuels publicitaires visibles" ON storage.objects
 FOR SELECT TO anon,authenticated USING (bucket_id='rocy-publicites');
DROP POLICY IF EXISTS "Gestion des visuels publicitaires" ON storage.objects;
CREATE POLICY "Gestion des visuels publicitaires" ON storage.objects
 FOR INSERT TO authenticated WITH CHECK (bucket_id='rocy-publicites' AND public.rocy_peut_gerer_publicites());
DROP POLICY IF EXISTS "Modification des visuels publicitaires" ON storage.objects;
CREATE POLICY "Modification des visuels publicitaires" ON storage.objects
 FOR UPDATE TO authenticated USING (bucket_id='rocy-publicites' AND public.rocy_peut_gerer_publicites())
 WITH CHECK (bucket_id='rocy-publicites' AND public.rocy_peut_gerer_publicites());
DROP POLICY IF EXISTS "Suppression des visuels publicitaires" ON storage.objects;
CREATE POLICY "Suppression des visuels publicitaires" ON storage.objects
 FOR DELETE TO authenticated USING (bucket_id='rocy-publicites' AND public.rocy_peut_gerer_publicites());

-- Inclure la nouvelle autorisation dans le RPC de session déjà utilisé par le site.
CREATE OR REPLACE FUNCTION public.rocy_mes_acces()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
  v_role text;
  v_role_profil text;
  v_permissions jsonb := '{}'::jsonb;
  v_actif boolean := true;
  v_est_admin_principal boolean := false;
  v_compte_bloque boolean := true;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('connecte',false,'permissions','{}'::jsonb);
  END IF;
  v_est_admin_principal := v_user_id = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid;
  SELECT p.role,COALESCE(p.compte_bloque,true)
    INTO v_role_profil,v_compte_bloque
    FROM public.profils p WHERE p.id=v_user_id;
  IF v_est_admin_principal THEN
    v_role:='admin_principal';v_actif:=true;
    v_permissions:=jsonb_build_object(
      'produits.lire',true,'produits.valider',true,'produits.refuser',true,'produits.signaler',true,
      'commandes.lire',true,'commandes.modifier',true,'livraisons.lire',true,'livraisons.modifier',true,
      'paiements.lire',true,'commissions.lire',true,'fonds.lire',true,'retraits.lire',true,
      'retraits.modifier',true,'retraits.refuser',true,'retraits.declarer_paiement_manuel',true,
      'retraits.preuves.lire',true,'remboursements.traiter',true,'journal_financier.lire',true,
      'messages.lire',true,'messages.repondre',true,'reclamations.lire',true,'reclamations.traiter',true,
      'litiges.lire',true,'litiges.traiter',true,'litiges.instruire',true,
      'avantages.lire',true,'avantages.attribuer',true,'paiements.verifier',true,
      'gestion_publicites',true
    );
  ELSE
    SELECT c.role,c.permissions,c.actif INTO v_role,v_permissions,v_actif
      FROM public.rocy_collaborateurs c WHERE c.user_id=v_user_id;
    IF NOT FOUND THEN
      v_role:=v_role_profil;v_permissions:='{}'::jsonb;v_actif:=true;
    ELSIF NOT COALESCE(v_actif,false) THEN
      v_role:=v_role_profil;v_permissions:='{}'::jsonb;v_actif:=true;
    ELSE
      v_permissions:=COALESCE(v_permissions,'{}'::jsonb);
    END IF;
  END IF;
  IF v_compte_bloque AND NOT v_est_admin_principal THEN
    v_role:=COALESCE(v_role_profil,'utilisateur');v_actif:=false;v_permissions:='{}'::jsonb;
  END IF;
  RETURN jsonb_build_object(
    'connecte',true,'user_id',v_user_id,'role',v_role,'actif',COALESCE(v_actif,false),
    'est_admin_principal',v_est_admin_principal,
    'compte_bloque',CASE WHEN v_est_admin_principal THEN false ELSE COALESCE(v_compte_bloque,true) END,
    'permissions',COALESCE(v_permissions,'{}'::jsonb)
  );
END;
$function$;
