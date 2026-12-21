-- Vue publique en lecture seule, avec respect des politiques RLS sous-jacentes.
CREATE OR REPLACE VIEW public.rocy_catalogue_public WITH (security_invoker=true) AS
SELECT id,nom,prix,description,ville,photo,photos,categorie,nom_vendeur,created_at,
       boost_fin,boost_debut,fin_pro_vendeur,
       CASE
         WHEN fin_pro_vendeur>now() AND COALESCE(boost_debut,'-infinity'::timestamptz)<=now() AND boost_fin>now() THEN 0
         WHEN fin_pro_vendeur>now() THEN 1
         WHEN COALESCE(boost_debut,'-infinity'::timestamptz)<=now() AND boost_fin>now() THEN 2
         ELSE 3
       END::smallint AS priorite_catalogue,
       nom_entreprise,type_vendeur
FROM public.produits p WHERE statut='en_ligne';

CREATE OR REPLACE FUNCTION public.rocy_sync_profil_pro_vers_produits()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.statut_pro IS DISTINCT FROM OLD.statut_pro
     OR NEW.abonnement IS DISTINCT FROM OLD.abonnement
     OR NEW.is_pro IS DISTINCT FROM OLD.is_pro
     OR NEW.fin_pro IS DISTINCT FROM OLD.fin_pro
     OR NEW.pro_fin IS DISTINCT FROM OLD.pro_fin
     OR NEW.date_fin_pro IS DISTINCT FROM OLD.date_fin_pro
     OR NEW.statut IS DISTINCT FROM OLD.statut
     OR NEW.type_compte IS DISTINCT FROM OLD.type_compte
     OR NEW.statut_vendeur IS DISTINCT FROM OLD.statut_vendeur THEN
    PERFORM public.rocy_synchroniser_statut_pro_vendeur(NEW.id);
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS rocy_sync_profil_pro_vers_produits ON public.profils;
CREATE TRIGGER rocy_sync_profil_pro_vers_produits
AFTER UPDATE OF statut_pro,abonnement,is_pro,fin_pro,pro_fin,date_fin_pro,statut,type_compte,statut_vendeur
ON public.profils FOR EACH ROW EXECUTE FUNCTION public.rocy_sync_profil_pro_vers_produits();
REVOKE ALL ON FUNCTION public.rocy_sync_profil_pro_vers_produits() FROM PUBLIC, anon, authenticated;
