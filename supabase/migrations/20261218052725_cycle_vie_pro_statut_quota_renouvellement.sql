-- Cycle de vie PRO : statut central, expiration, quota et synchronisation.
-- Cette migration a été appliquée sur le projet Supabase ROCYINTER.

CREATE OR REPLACE FUNCTION public.rocy_pro_est_actif(p_vendeur_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT CASE WHEN p_vendeur_id IS NULL THEN false ELSE
  EXISTS (SELECT 1 FROM public.rocy_avantages_commerciaux a
   WHERE a.vendeur_id=p_vendeur_id AND a.type_avantage='pro'
    AND a.statut='actif' AND a.date_debut<=now() AND a.date_fin>now())
  OR EXISTS (SELECT 1 FROM public.profils p WHERE p.id=p_vendeur_id
   AND (p.statut_pro='pro' OR p.abonnement='pro' OR p.is_pro=true
    OR p.statut='pro' OR p.type_compte='pro' OR p.statut_vendeur='pro')
   AND GREATEST(COALESCE(p.fin_pro,'-infinity'::timestamptz),
    COALESCE(p.pro_fin,'-infinity'::timestamptz),
    COALESCE(p.date_fin_pro,'-infinity'::timestamptz))>now())
 END;
$$;
REVOKE ALL ON FUNCTION public.rocy_pro_est_actif(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_pro_est_actif(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.rocy_mon_statut_pro()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE v_uid uuid:=auth.uid(); v_fin timestamptz; v_actif boolean;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
 SELECT GREATEST(COALESCE(p.fin_pro,'-infinity'::timestamptz),
  COALESCE(p.pro_fin,'-infinity'::timestamptz),
  COALESCE(p.date_fin_pro,'-infinity'::timestamptz),
  COALESCE((SELECT max(a.date_fin) FROM public.rocy_avantages_commerciaux a
   WHERE a.vendeur_id=v_uid AND a.type_avantage='pro' AND a.statut='actif'
    AND a.date_debut<=now() AND a.date_fin>now()),'-infinity'::timestamptz))
 INTO v_fin FROM public.profils p WHERE p.id=v_uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Profil introuvable.'; END IF;
 v_actif:=public.rocy_pro_est_actif(v_uid);
 RETURN jsonb_build_object('is_pro',v_actif,'fin_pro',NULLIF(v_fin,'-infinity'::timestamptz));
END; $$;
REVOKE ALL ON FUNCTION public.rocy_mon_statut_pro() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_mon_statut_pro() TO authenticated;

ALTER TABLE public.produits ADD COLUMN IF NOT EXISTS fin_pro_vendeur timestamptz;

CREATE OR REPLACE FUNCTION public.rocy_synchroniser_statut_pro_vendeur(p_vendeur_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE v_actif boolean; v_fin timestamptz; v_n integer:=0;
BEGIN
 v_actif:=public.rocy_pro_est_actif(p_vendeur_id);
 SELECT GREATEST(COALESCE(p.fin_pro,'-infinity'::timestamptz),
  COALESCE(p.pro_fin,'-infinity'::timestamptz),
  COALESCE(p.date_fin_pro,'-infinity'::timestamptz),
  COALESCE((SELECT max(a.date_fin) FROM public.rocy_avantages_commerciaux a
   WHERE a.vendeur_id=p_vendeur_id AND a.type_avantage='pro' AND a.statut='actif'
    AND a.date_debut<=now() AND a.date_fin>now()),'-infinity'::timestamptz))
 INTO v_fin FROM public.profils p WHERE p.id=p_vendeur_id;
 UPDATE public.produits SET
  statut_vendeur=CASE WHEN v_actif THEN 'pro' ELSE 'gratuit' END,
  abonnement=CASE WHEN v_actif THEN 'pro' ELSE 'gratuit' END,
  type_compte=CASE WHEN v_actif THEN 'pro' ELSE 'gratuit' END,
  fin_pro_vendeur=CASE WHEN v_actif THEN NULLIF(v_fin,'-infinity'::timestamptz) ELSE NULL END
 WHERE vendeur_id=p_vendeur_id OR user_id=p_vendeur_id;
 GET DIAGNOSTICS v_n=ROW_COUNT; RETURN v_n;
END; $$;
REVOKE ALL ON FUNCTION public.rocy_synchroniser_statut_pro_vendeur(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_synchroniser_statut_pro_vendeur(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.rocy_actualiser_abonnements_pro()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE v_n integer:=0; r record;
BEGIN
 FOR r IN SELECT p.id FROM public.profils p
  WHERE (p.statut_pro='pro' OR p.abonnement='pro' OR p.is_pro=true
   OR p.statut='pro' OR p.type_compte='pro' OR p.statut_vendeur='pro')
   AND NOT public.rocy_pro_est_actif(p.id)
  FOR UPDATE
 LOOP
  UPDATE public.profils SET statut_pro='expire',abonnement='gratuit',is_pro=false,
   statut=CASE WHEN statut='pro' THEN 'gratuit' ELSE statut END,
   type_compte=CASE WHEN type_compte='pro' THEN 'gratuit' ELSE type_compte END,
   statut_vendeur=CASE WHEN statut_vendeur='pro' THEN 'gratuit' ELSE statut_vendeur END
  WHERE id=r.id;
  PERFORM public.rocy_synchroniser_statut_pro_vendeur(r.id);
  v_n:=v_n+1;
 END LOOP;
 RETURN v_n;
END; $$;
REVOKE ALL ON FUNCTION public.rocy_actualiser_abonnements_pro() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_actualiser_abonnements_pro() TO service_role;

CREATE OR REPLACE FUNCTION public.rocy_publier_produit(
 p_nom text,p_prix bigint,p_categorie text,p_ville text,p_livraison text,
 p_description text,p_photo text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE v_uid uuid:=auth.uid(); v_role text; v_email text; v_pro boolean:=false;
 v_nombre integer:=0; v_taux numeric; v_commission numeric; v_fin_pro timestamptz; v_id bigint;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
 IF public.rocy_compte_est_bloque() THEN RAISE EXCEPTION 'Votre compte est bloqué. Publication impossible.'; END IF;
 IF p_nom IS NULL OR length(trim(p_nom))=0 OR p_prix IS NULL OR p_prix<=0
  OR p_ville IS NULL OR length(trim(p_ville))=0 THEN
  RAISE EXCEPTION 'Nom, prix et ville obligatoires.';
 END IF;
 SELECT role,email INTO v_role,v_email FROM public.profils WHERE id=v_uid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Profil vendeur introuvable.'; END IF;
 IF v_role NOT IN ('vendeur','admin') THEN RAISE EXCEPTION 'Accès réservé aux vendeurs.'; END IF;
 v_pro:=public.rocy_pro_est_actif(v_uid);
 IF v_role<>'admin' AND NOT v_pro THEN
  SELECT count(*) INTO v_nombre FROM public.produits
   WHERE statut='en_ligne' AND (vendeur_id=v_uid OR user_id=v_uid);
  IF v_nombre>=5 THEN RAISE EXCEPTION 'Limite gratuite atteinte : 5 annonces publiées. Passez PRO.'; END IF;
 END IF;
 SELECT GREATEST(COALESCE(p.fin_pro,'-infinity'::timestamptz),
  COALESCE(p.pro_fin,'-infinity'::timestamptz),
  COALESCE(p.date_fin_pro,'-infinity'::timestamptz),
  COALESCE((SELECT max(a.date_fin) FROM public.rocy_avantages_commerciaux a
   WHERE a.vendeur_id=v_uid AND a.type_avantage='pro' AND a.statut='actif'
    AND a.date_debut<=now() AND a.date_fin>now()),'-infinity'::timestamptz))
 INTO v_fin_pro FROM public.profils p WHERE p.id=v_uid;
 v_taux:=CASE WHEN p_prix<=500000 THEN 8.5 WHEN p_prix<=2000000 THEN 7.5 ELSE 6.5 END;
 v_commission:=round(p_prix*v_taux/100,2);
 INSERT INTO public.produits(nom,titre,prix,prix_produit,categorie,ville,livraison,description,
  photo,photo_url,image,vendeur_id,user_id,email_vendeur,vendeur_email,statut,en_ligne,
  commission,commission_rocy,commission_pourcentage,frais_service,montant_vendeur,
  statut_vendeur,abonnement,type_compte,fin_pro_vendeur)
 VALUES(trim(p_nom),trim(p_nom),p_prix,p_prix,p_categorie,p_ville,p_livraison,p_description,
  p_photo,p_photo,p_photo,v_uid,v_uid,v_email,v_email,'en_ligne',true,
  v_commission,v_commission,v_taux,v_commission,p_prix-v_commission,
  CASE WHEN v_pro THEN 'pro' ELSE 'gratuit' END,
  CASE WHEN v_pro THEN 'pro' ELSE 'gratuit' END,
  CASE WHEN v_pro THEN 'pro' ELSE 'gratuit' END,
  CASE WHEN v_pro THEN NULLIF(v_fin_pro,'-infinity'::timestamptz) ELSE NULL END)
 RETURNING id INTO v_id; RETURN v_id;
END; $$;

-- Le profil vendeur est verrouillé avant le calcul d'une nouvelle échéance payée.
DO $$
DECLARE d text; needle text; replacement text;
BEGIN
 needle:='        v_montant_attribue := 2000::bigint * p_duree_mois::bigint;'||E'\n\n        SELECT GREATEST(';
 replacement:='        v_montant_attribue := 2000::bigint * p_duree_mois::bigint;'||
  E'\n\n        PERFORM 1 FROM public.profils WHERE id = v_paiement.vendeur_uuid FOR UPDATE;'||
  E'\n        IF NOT FOUND THEN RAISE EXCEPTION ''Profil du vendeur introuvable.''; END IF;'||
  E'\n\n        SELECT GREATEST(';
 SELECT pg_get_functiondef('public.rocy_attribuer_avantage_paiement_v2(uuid,text,text,integer,bigint,integer)'::regprocedure) INTO d;
 IF position(needle in d)=0 THEN RAISE EXCEPTION 'Point d''insertion du verrou PRO introuvable.'; END IF;
 EXECUTE replace(d,needle,replacement);
END; $$;

CREATE OR REPLACE FUNCTION public.rocy_sync_profil_pro_vers_produits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.statut_pro IS DISTINCT FROM OLD.statut_pro OR NEW.abonnement IS DISTINCT FROM OLD.abonnement
  OR NEW.is_pro IS DISTINCT FROM OLD.is_pro OR NEW.fin_pro IS DISTINCT FROM OLD.fin_pro
  OR NEW.pro_fin IS DISTINCT FROM OLD.pro_fin OR NEW.date_fin_pro IS DISTINCT FROM OLD.date_fin_pro
  OR NEW.statut IS DISTINCT FROM OLD.statut OR NEW.type_compte IS DISTINCT FROM OLD.type_compte
  OR NEW.statut_vendeur IS DISTINCT FROM OLD.statut_vendeur THEN
  UPDATE public.produits SET
   statut_vendeur=CASE WHEN public.rocy_pro_est_actif(NEW.id) THEN 'pro' ELSE 'gratuit' END,
   abonnement=CASE WHEN public.rocy_pro_est_actif(NEW.id) THEN 'pro' ELSE 'gratuit' END,
   type_compte=CASE WHEN public.rocy_pro_est_actif(NEW.id) THEN 'pro' ELSE 'gratuit' END,
   fin_pro_vendeur=CASE WHEN public.rocy_pro_est_actif(NEW.id) THEN
    GREATEST(COALESCE(NEW.fin_pro,'-infinity'::timestamptz),
     COALESCE(NEW.pro_fin,'-infinity'::timestamptz),
     COALESCE(NEW.date_fin_pro,'-infinity'::timestamptz)) ELSE NULL END
  WHERE vendeur_id=NEW.id OR user_id=NEW.id;
 END IF; RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS rocy_sync_profil_pro_vers_produits ON public.profils;
CREATE TRIGGER rocy_sync_profil_pro_vers_produits
AFTER UPDATE OF statut_pro,abonnement,is_pro,fin_pro,pro_fin,date_fin_pro,statut,type_compte,statut_vendeur
ON public.profils FOR EACH ROW EXECUTE FUNCTION public.rocy_sync_profil_pro_vers_produits();
REVOKE ALL ON FUNCTION public.rocy_sync_profil_pro_vers_produits() FROM PUBLIC,anon,authenticated;

UPDATE public.produits p SET
 statut_vendeur=CASE WHEN public.rocy_pro_est_actif(COALESCE(p.vendeur_id,p.user_id)) THEN 'pro' ELSE 'gratuit' END,
 abonnement=CASE WHEN public.rocy_pro_est_actif(COALESCE(p.vendeur_id,p.user_id)) THEN 'pro' ELSE 'gratuit' END,
 type_compte=CASE WHEN public.rocy_pro_est_actif(COALESCE(p.vendeur_id,p.user_id)) THEN 'pro' ELSE 'gratuit' END,
 fin_pro_vendeur=CASE WHEN public.rocy_pro_est_actif(COALESCE(p.vendeur_id,p.user_id)) THEN
  (SELECT GREATEST(COALESCE(pr.fin_pro,'-infinity'::timestamptz),
   COALESCE(pr.pro_fin,'-infinity'::timestamptz),COALESCE(pr.date_fin_pro,'-infinity'::timestamptz))
   FROM public.profils pr WHERE pr.id=COALESCE(p.vendeur_id,p.user_id))
  ELSE NULL END;
