-- ROCYINTER — alerter les validateurs des révisions et ne pas tronquer l'historique
CREATE OR REPLACE FUNCTION public.rocy_admin_lister_historique_moderation()
RETURNS SETOF jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT public.rocy_admin_verifier_permission_annonces('produits.lire') THEN
    RAISE EXCEPTION 'Permission insuffisante pour consulter l’historique des annonces.';
  END IF;
  RETURN QUERY
  SELECT jsonb_build_object(
    'id',h.id,'produit_id',h.produit_id,'acteur_id',h.acteur_id,
    'acteur',COALESCE(NULLIF(pr.nom_complet,''),NULLIF(pr.nom,''),'Équipe ROCYINTER'),
    'action',h.action,'ancien_statut',h.ancien_statut,
    'nouveau_statut',h.nouveau_statut,'motif',h.motif,
    'details',h.details,'created_at',h.created_at
  )
  FROM public.rocy_historique_moderation_annonces h
  LEFT JOIN public.profils pr ON pr.id=h.acteur_id
  ORDER BY h.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.rocy_notifier_revision_annonce_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_admin record;
  v_nom text;
BEGIN
  v_nom:=coalesce(nullif(btrim(NEW.donnees_proposees->>'nom'),''),'Annonce');
  FOR v_admin IN
    SELECT p.id
    FROM public.profils p
    WHERE COALESCE(p.compte_bloque,false)=false
      AND (
        p.id='70220846-67a5-4f26-ac18-59adf380d9a0'::uuid
        OR EXISTS (
          SELECT 1 FROM public.rocy_collaborateurs c
          WHERE c.user_id=p.id
            AND c.actif IS TRUE
            AND COALESCE(c.permissions,'{}'::jsonb) @> '{"produits.valider":true}'::jsonb
        )
      )
  LOOP
    INSERT INTO public.notifications_utilisateurs
      (destinataire_id,type,titre,message,reference_type,reference_id,donnees)
    SELECT
      v_admin.id,'annonce_modification_a_verifier','Modification d’annonce à vérifier',
      'Le vendeur a soumis une modification importante pour « '||left(v_nom,160)||' ». La version actuellement publiée reste visible.',
      'revision_annonce',NULL,
      jsonb_build_object('produit_id',NEW.produit_id,'revision_id',NEW.id,'vendeur_id',NEW.vendeur_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.notifications_utilisateurs n
      WHERE n.destinataire_id=v_admin.id
        AND n.type='annonce_modification_a_verifier'
        AND n.donnees->>'revision_id'=NEW.id::text
    );
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.rocy_notifier_revision_annonce_admin() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_rocy_notifier_revision_annonce_admin ON public.rocy_revisions_annonces;
CREATE TRIGGER trg_rocy_notifier_revision_annonce_admin
AFTER INSERT ON public.rocy_revisions_annonces
FOR EACH ROW
EXECUTE FUNCTION public.rocy_notifier_revision_annonce_admin();

REVOKE ALL ON FUNCTION public.rocy_admin_lister_historique_moderation() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_historique_moderation() TO authenticated;
NOTIFY pgrst, 'reload schema';
