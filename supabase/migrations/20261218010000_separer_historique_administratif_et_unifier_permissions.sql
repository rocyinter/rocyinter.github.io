CREATE TABLE public.rocy_historique_administratif (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  acteur_id uuid,
  collaborateur_id uuid,
  action text NOT NULL CHECK (action IN ('collaborateur_cree','collaborateur_modifie','collaborateur_desactive')),
  resultat text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'rpc',
  source_journal_id uuid UNIQUE,
  source_snapshot jsonb
);
COMMENT ON TABLE public.rocy_historique_administratif IS 'Historique administratif des opérations sur les collaborateurs. Séparé du journal financier et des traces techniques.';
ALTER TABLE public.rocy_historique_administratif ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rocy_historique_administratif FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.rocy_historique_administratif TO service_role;

INSERT INTO public.rocy_historique_administratif
(id, acteur_id, collaborateur_id, action, resultat, details, created_at, source, source_journal_id, source_snapshot)
SELECT j.id, j.acteur_id, NULLIF(j.details->>'collaborateur_id','')::uuid, j.action, j.resultat, j.details,
       j.created_at, 'migration_journal_financier', j.id, to_jsonb(j)
FROM public.rocy_journal_financier j
WHERE j.action IN ('collaborateur_cree','collaborateur_modifie','collaborateur_desactive')
ON CONFLICT (source_journal_id) DO NOTHING;

DO $$
DECLARE v_source integer; v_archive integer;
BEGIN
  SELECT count(*) INTO v_source FROM public.rocy_journal_financier
  WHERE action IN ('collaborateur_cree','collaborateur_modifie','collaborateur_desactive');
  SELECT count(*) INTO v_archive FROM public.rocy_historique_administratif
  WHERE source = 'migration_journal_financier';
  IF v_source <> v_archive THEN
    RAISE EXCEPTION 'Archivage administratif incomplet : % événements source, % archivés.', v_source, v_archive;
  END IF;
END;
$$;

DELETE FROM public.rocy_journal_financier
WHERE action IN ('collaborateur_cree','collaborateur_modifie','collaborateur_desactive');

CREATE OR REPLACE FUNCTION public.rocy_configuration_permissions_collaborateur()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'permissions_autorisees', jsonb_build_array(
      'produits.lire','produits.valider','produits.refuser','produits.signaler',
      'commandes.lire','commandes.modifier','livraisons.lire','livraisons.modifier',
      'paiements.lire','commissions.lire','fonds.lire','retraits.lire','retraits.modifier',
      'retraits.refuser','retraits.declarer_paiement_manuel','retraits.preuves.lire',
      'remboursements.traiter','journal_financier.lire','messages.lire','messages.repondre',
      'reclamations.lire','reclamations.traiter','litiges.lire','litiges.traiter',
      'litiges.instruire','avantages.lire','avantages.attribuer','paiements.verifier'
    ),
    'permissions_par_role', jsonb_build_object(
      'gestionnaire_annonces', jsonb_build_object(
        'produits.lire',true,'produits.valider',true,'produits.refuser',true,'produits.signaler',true
      ),
      'gestionnaire_commandes', jsonb_build_object(
        'commandes.lire',true,'commandes.modifier',true,'livraisons.lire',true,'livraisons.modifier',true
      ),
      'gestionnaire_financier', jsonb_build_object(
        'paiements.lire',true,'commissions.lire',true,'fonds.lire',true,'retraits.lire',true,
        'retraits.modifier',true,'retraits.refuser',true,'retraits.declarer_paiement_manuel',true,
        'retraits.preuves.lire',true,'journal_financier.lire',true,'remboursements.traiter',true,
        'litiges.lire',true,'litiges.traiter',true,'avantages.lire',true,'avantages.attribuer',true,
        'paiements.verifier',true
      ),
      'service_client', jsonb_build_object(
        'messages.lire',true,'messages.repondre',true,'reclamations.lire',true,'reclamations.traiter',true,
        'litiges.lire',true,'litiges.instruire',true,'avantages.lire',true
      )
    )
  );
$$;
REVOKE ALL ON FUNCTION public.rocy_configuration_permissions_collaborateur() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_configuration_permissions_collaborateur() TO service_role;

CREATE OR REPLACE FUNCTION public.rocy_a_permission(p_permission text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE v_actif boolean; v_permissions jsonb; v_config jsonb;
BEGIN
  IF p_permission IS NULL THEN RETURN false; END IF;
  v_config := public.rocy_configuration_permissions_collaborateur();
  IF NOT COALESCE((v_config->'permissions_autorisees') ? p_permission, false) THEN RETURN false; END IF;
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF auth.uid() = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN RETURN true; END IF;
  IF public.rocy_compte_est_bloque() THEN RETURN false; END IF;
  SELECT c.actif,c.permissions INTO v_actif,v_permissions
  FROM public.rocy_collaborateurs c WHERE c.user_id=auth.uid();
  IF NOT FOUND OR v_actif IS DISTINCT FROM true THEN RETURN false; END IF;
  RETURN COALESCE(v_permissions @> jsonb_build_object(p_permission,true),false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_gerer_collaborateur(
  p_user_id uuid,p_role text,p_permissions jsonb DEFAULT '{}'::jsonb,p_actif boolean DEFAULT true
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_config jsonb; v_permissions_autorisees jsonb; v_permissions_par_role jsonb;
  v_permissions jsonb := '{}'::jsonb; v_ancien_role text; v_anciennes_permissions jsonb;
  v_ancien_actif boolean; v_existe boolean := false; v_nouvel_actif boolean; v_action text;
BEGIN
  IF auth.uid() IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Accès refusé : administrateur principal uniquement.';
  END IF;
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'Identifiant utilisateur obligatoire.'; END IF;
  IF p_user_id=auth.uid() THEN RAISE EXCEPTION 'Impossible de modifier son propre compte collaborateur.'; END IF;
  IF p_role IS NULL OR p_role NOT IN ('admin_secondaire','gestionnaire_annonces','gestionnaire_commandes','gestionnaire_financier','service_client') THEN
    RAISE EXCEPTION 'Rôle collaborateur non autorisé.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profils WHERE id=p_user_id) THEN
    RAISE EXCEPTION 'Ce compte utilisateur n’existe pas.';
  END IF;
  v_config:=public.rocy_configuration_permissions_collaborateur();
  v_permissions_autorisees:=v_config->'permissions_autorisees';
  v_permissions_par_role:=v_config->'permissions_par_role';
  IF p_role='admin_secondaire' THEN
    IF p_permissions IS NULL OR jsonb_typeof(p_permissions)<>'object' THEN
      RAISE EXCEPTION 'Les permissions doivent être un objet JSON.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_each(p_permissions) AS e(cle,valeur)
      WHERE NOT (v_permissions_autorisees ? e.cle) OR jsonb_typeof(e.valeur)<>'boolean'
    ) THEN RAISE EXCEPTION 'Une permission est inconnue ou sa valeur est invalide.'; END IF;
    v_permissions:=p_permissions;
  ELSE
    v_permissions:=COALESCE(v_permissions_par_role->p_role,'{}'::jsonb);
    IF jsonb_typeof(v_permissions)<>'object' OR v_permissions='{}'::jsonb THEN
      RAISE EXCEPTION 'Configuration de permissions absente pour le rôle.';
    END IF;
  END IF;
  v_nouvel_actif:=COALESCE(p_actif,true);
  SELECT c.role,c.permissions,c.actif INTO v_ancien_role,v_anciennes_permissions,v_ancien_actif
  FROM public.rocy_collaborateurs c WHERE c.user_id=p_user_id FOR UPDATE;
  v_existe:=FOUND;
  INSERT INTO public.rocy_collaborateurs(user_id,role,permissions,actif,created_by,updated_at)
  VALUES(p_user_id,p_role,v_permissions,v_nouvel_actif,auth.uid(),now())
  ON CONFLICT(user_id) DO UPDATE SET role=EXCLUDED.role,permissions=EXCLUDED.permissions,
    actif=EXCLUDED.actif,updated_at=now();
  IF NOT v_existe THEN v_action:='collaborateur_cree';
  ELSIF NOT v_nouvel_actif THEN v_action:='collaborateur_desactive';
  ELSE v_action:='collaborateur_modifie'; END IF;
  INSERT INTO public.rocy_historique_administratif(acteur_id,collaborateur_id,action,resultat,details,source)
  VALUES(auth.uid(),p_user_id,v_action,'operation_collaborateur_enregistree',
    jsonb_build_object(
      'collaborateur_id',p_user_id,'ancien_role',v_ancien_role,'nouveau_role',p_role,
      'anciennes_permissions',COALESCE(v_anciennes_permissions,'{}'::jsonb),
      'nouvelles_permissions',v_permissions,'ancien_actif',v_ancien_actif,
      'nouvel_actif',v_nouvel_actif,'collaborateur_existant',v_existe
    ),'rpc');
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_lire_historique_administratif(p_limite integer DEFAULT 100)
RETURNS TABLE(id uuid,acteur_id uuid,collaborateur_id uuid,action text,resultat text,details jsonb,created_at timestamptz,source text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS DISTINCT FROM '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid THEN
    RAISE EXCEPTION 'Accès refusé : administrateur principal uniquement.';
  END IF;
  RETURN QUERY
  SELECT h.id,h.acteur_id,h.collaborateur_id,h.action,h.resultat,h.details,h.created_at,h.source
  FROM public.rocy_historique_administratif h
  ORDER BY h.created_at DESC,h.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limite,100),1),200);
END;
$function$;
REVOKE ALL ON FUNCTION public.rocy_lire_historique_administratif(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_lire_historique_administratif(integer) TO authenticated;
