ALTER TABLE public.produits
  ADD COLUMN IF NOT EXISTS prix_montant numeric(18,2),
  ADD COLUMN IF NOT EXISTS devise_prix text NOT NULL DEFAULT 'XOF';
UPDATE public.produits
SET prix_montant = COALESCE(prix_montant, prix::numeric),
    devise_prix = COALESCE(NULLIF(upper(devise_prix),''),'XOF')
WHERE prix_montant IS NULL OR devise_prix IS NULL;
ALTER TABLE public.produits
  ALTER COLUMN prix_montant SET DEFAULT 0,
  ADD CONSTRAINT produits_devise_prix_chk CHECK (devise_prix IN ('XOF','EUR','USD','GBP','NGN','GHS'));
ALTER TABLE public.commandes
  ADD COLUMN IF NOT EXISTS montant_articles_original numeric(18,2),
  ADD COLUMN IF NOT EXISTS devise_articles_original text,
  ADD COLUMN IF NOT EXISTS frais_livraison_original numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS devise_livraison_original text NOT NULL DEFAULT 'XOF',
  ADD COLUMN IF NOT EXISTS montant_articles_xof bigint,
  ADD COLUMN IF NOT EXISTS frais_livraison_xof bigint,
  ADD COLUMN IF NOT EXISTS taux_articles_vers_xof numeric(24,12),
  ADD COLUMN IF NOT EXISTS taux_livraison_vers_xof numeric(24,12),
  ADD COLUMN IF NOT EXISTS taux_change_maj timestamptz;
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS montant_articles_original numeric(18,2),
  ADD COLUMN IF NOT EXISTS devise_articles_original text,
  ADD COLUMN IF NOT EXISTS frais_livraison_original numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS devise_livraison_original text NOT NULL DEFAULT 'XOF',
  ADD COLUMN IF NOT EXISTS montant_articles_xof bigint,
  ADD COLUMN IF NOT EXISTS frais_livraison_xof bigint,
  ADD COLUMN IF NOT EXISTS taux_articles_vers_xof numeric(24,12),
  ADD COLUMN IF NOT EXISTS taux_livraison_vers_xof numeric(24,12),
  ADD COLUMN IF NOT EXISTS taux_change_maj timestamptz;

CREATE OR REPLACE FUNCTION public.rocy_publier_produit_multidevise(
 p_nom text,p_prix numeric,p_devise text,p_categorie text,p_ville text,
 p_livraison text,p_description text,p_photo text,p_photos text[]
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp' AS $$
DECLARE v_id bigint; v_devise text := upper(COALESCE(p_devise,'XOF'));
BEGIN
 IF p_prix IS NULL OR p_prix <= 0 OR p_prix > 9999999999999999.99
    OR p_prix <> round(p_prix,2) OR v_devise NOT IN ('XOF','EUR','USD','GBP','NGN','GHS') THEN
   RAISE EXCEPTION 'Prix ou devise invalide.';
 END IF;
 v_id := public.rocy_publier_produit_avec_photos(
   p_nom,round(p_prix)::bigint,p_categorie,p_ville,p_livraison,p_description,p_photo,p_photos
 );
 UPDATE public.produits SET prix_montant=p_prix,devise_prix=v_devise WHERE id=v_id;
 RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.rocy_modifier_produit_multidevise(
 p_id bigint,p_nom text,p_prix numeric,p_devise text,p_categorie text,p_ville text,
 p_livraison text,p_description text,p_photo text,p_photos text[]
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp' AS $$
DECLARE v_id bigint; v_devise text := upper(COALESCE(p_devise,'XOF'));
BEGIN
 IF p_prix IS NULL OR p_prix <= 0 OR p_prix > 9999999999999999.99
    OR p_prix <> round(p_prix,2) OR v_devise NOT IN ('XOF','EUR','USD','GBP','NGN','GHS') THEN
   RAISE EXCEPTION 'Prix ou devise invalide.';
 END IF;
 v_id := public.rocy_modifier_produit_avec_photos(
   p_id,p_nom,round(p_prix)::bigint,p_categorie,p_ville,p_livraison,p_description,p_photo,p_photos
 );
 UPDATE public.produits SET prix_montant=p_prix,devise_prix=v_devise WHERE id=v_id;
 RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_creer_commande_multidevise(
 p_produit_id bigint,p_taille text,p_qty integer,
 p_frais_livraison numeric DEFAULT 0,p_devise_livraison text DEFAULT 'XOF'
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp' AS $$
DECLARE v_id uuid; v_prix numeric(18,2); v_devise text; v_livraison_devise text := upper(COALESCE(p_devise_livraison,'XOF'));
BEGIN
 IF p_frais_livraison IS NULL OR p_frais_livraison < 0 OR p_frais_livraison > 9999999999999999.99
    OR p_frais_livraison <> round(p_frais_livraison,2)
    OR v_livraison_devise NOT IN ('XOF','EUR','USD','GBP','NGN','GHS') THEN
   RAISE EXCEPTION 'Frais ou devise de livraison invalides.';
 END IF;
 SELECT COALESCE(prix_montant,prix::numeric),COALESCE(devise_prix,'XOF')
 INTO v_prix,v_devise FROM public.produits
 WHERE id=p_produit_id AND statut='en_ligne';
 IF NOT FOUND THEN RAISE EXCEPTION 'Ce produit est introuvable.'; END IF;
 v_id := public.rocy_acheteur_creer_commande(p_produit_id,p_taille,p_qty);
 UPDATE public.commandes SET
   montant_articles_original=v_prix*p_qty,
   devise_articles_original=v_devise,
   frais_livraison_original=p_frais_livraison,
   devise_livraison_original=v_livraison_devise
 WHERE id=v_id;
 UPDATE public.transactions SET
   montant_articles_original=v_prix*p_qty,
   devise_articles_original=v_devise,
   frais_livraison_original=p_frais_livraison,
   devise_livraison_original=v_livraison_devise
 WHERE commande_id=v_id;
 RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.rocy_finaliser_conversion_commande(
 p_commande_id uuid,p_montant_articles_xof bigint,p_frais_livraison_xof bigint,
 p_taux_articles_vers_xof numeric,p_taux_livraison_vers_xof numeric,p_taux_change_maj timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp' AS $$
DECLARE v_c public.commandes%ROWTYPE; v_t public.transactions%ROWTYPE;
 v_commission bigint; v_taux numeric; v_total bigint; v_devise text;
BEGIN
 IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Accès serveur uniquement.'; END IF;
 IF p_montant_articles_xof IS NULL OR p_montant_articles_xof <= 0
    OR p_frais_livraison_xof IS NULL OR p_frais_livraison_xof < 0
    OR p_taux_articles_vers_xof IS NULL OR p_taux_articles_vers_xof <= 0
    OR p_taux_livraison_vers_xof IS NULL OR p_taux_livraison_vers_xof <= 0
    OR p_taux_change_maj IS NULL OR p_taux_change_maj > now() + interval '5 minutes'
    OR p_taux_change_maj < now() - interval '36 hours' THEN
   RAISE EXCEPTION 'Conversion de devise invalide ou taux trop ancien.';
 END IF;
 SELECT * INTO v_c FROM public.commandes WHERE id=p_commande_id FOR UPDATE;
 IF NOT FOUND OR v_c.statut <> 'en_attente_paiement' THEN RAISE EXCEPTION 'Commande non payable.'; END IF;
 SELECT * INTO v_t FROM public.transactions WHERE commande_id=p_commande_id FOR UPDATE;
 IF NOT FOUND OR v_t.statut_escrow <> 'en_attente_paiement' THEN RAISE EXCEPTION 'Transaction non payable.'; END IF;
 v_taux := CASE WHEN p_montant_articles_xof <= 500000 THEN 8.5
                WHEN p_montant_articles_xof <= 2000000 THEN 7.5 ELSE 6.5 END;
 v_commission := round(p_montant_articles_xof * v_taux / 100);
 v_total := p_montant_articles_xof + p_frais_livraison_xof;
 UPDATE public.commandes SET
   total=v_total,montant_total=v_total,montant_articles=p_montant_articles_xof,
   commission=v_commission,frais_livraison_total=p_frais_livraison_xof,
   frais_vendeur=p_frais_livraison_xof,montant_articles_xof=p_montant_articles_xof,
   frais_livraison_xof=p_frais_livraison_xof,
   taux_articles_vers_xof=p_taux_articles_vers_xof,
   taux_livraison_vers_xof=p_taux_livraison_vers_xof,taux_change_maj=p_taux_change_maj
 WHERE id=p_commande_id;
 UPDATE public.transactions SET
   montant_total=v_total,montant_articles=p_montant_articles_xof,
   commission_taux=v_taux,commission_montant=v_commission,
   vendeur_recoit=p_montant_articles_xof-v_commission+p_frais_livraison_xof,
   montant_articles_xof=p_montant_articles_xof,frais_livraison_xof=p_frais_livraison_xof,
   taux_articles_vers_xof=p_taux_articles_vers_xof,
   taux_livraison_vers_xof=p_taux_livraison_vers_xof,taux_change_maj=p_taux_change_maj
 WHERE id=v_t.id;
 RETURN jsonb_build_object('success',true,'montant_articles_xof',p_montant_articles_xof,
   'frais_livraison_xof',p_frais_livraison_xof,'total_xof',v_total,
   'commission_xof',v_commission,'vendeur_recoit_xof',p_montant_articles_xof-v_commission+p_frais_livraison_xof);
END; $$;

REVOKE ALL ON FUNCTION public.rocy_finaliser_conversion_commande(uuid,bigint,bigint,numeric,numeric,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_finaliser_conversion_commande(uuid,bigint,bigint,numeric,numeric,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.rocy_publier_produit_multidevise(text,numeric,text,text,text,text,text,text,text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_modifier_produit_multidevise(bigint,text,numeric,text,text,text,text,text,text,text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_creer_commande_multidevise(bigint,text,integer,numeric,text) TO authenticated;

CREATE OR REPLACE VIEW public.rocy_catalogue_public AS
 SELECT id,nom,prix,description,ville,photo,photos,categorie,nom_vendeur,created_at,
 boost_fin,boost_debut,fin_pro_vendeur,
 CASE
  WHEN fin_pro_vendeur > now() AND COALESCE(boost_debut,'-infinity'::timestamptz)<=now() AND boost_fin>now() THEN 0
  WHEN fin_pro_vendeur > now() THEN 1
  WHEN COALESCE(boost_debut,'-infinity'::timestamptz)<=now() AND boost_fin>now() THEN 2
  ELSE 3
 END::smallint AS priorite_catalogue,
 nom_entreprise,type_vendeur,COALESCE(prix_montant,prix::numeric) AS prix_montant,
 COALESCE(devise_prix,'XOF') AS devise_prix
 FROM public.produits p WHERE statut='en_ligne';
