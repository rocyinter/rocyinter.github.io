-- Local fixture generated from read-only Supabase schema metadata. No production data.
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
END;
$roles$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE SCHEMA IF NOT EXISTS rocy_private;

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;

CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  name text NOT NULL,
  owner_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION storage.foldername(p_name text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT string_to_array(p_name, '/')
$$;
GRANT USAGE ON SCHEMA storage TO anon, authenticated;
GRANT EXECUTE ON FUNCTION storage.foldername(text) TO anon, authenticated;

-- Local-only fixture generated from read-only Supabase schema metadata. No production data.

CREATE SCHEMA IF NOT EXISTS rocy_private;

CREATE TABLE public."profils" (
  "id" uuid NOT NULL,
  "nom_complet" text,
  "telephone" text,
  "pays" text,
  "ville" text,
  "piece_identite_url" text,
  "kyc_statut" text DEFAULT 'non_verifie'::text,
  "kyc_date" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "role" text DEFAULT 'acheteur'::text CHECK (role = ANY (ARRAY['acheteur'::text, 'vendeur'::text, 'admin'::text])),
  "email" text,
  "nom" text,
  "email_technique" boolean DEFAULT false,
  "email_verifie" boolean DEFAULT false,
  "solde" numeric DEFAULT 0,
  "nom_entreprise" text,
  "photo_profil" text,
  "conditions_acceptees" boolean DEFAULT false,
  "statut" text DEFAULT 'gratuit'::text,
  "type_compte" text DEFAULT 'gratuit'::text,
  "abonnement" text DEFAULT 'gratuit'::text,
  "statut_vendeur" text DEFAULT 'gratuit'::text,
  "statut_pro" text DEFAULT 'gratuit'::text,
  "fin_pro" timestamp with time zone,
  "demande_pro" boolean DEFAULT false,
  "kyc_verifie" boolean DEFAULT false,
  "is_pro" boolean DEFAULT false,
  "pro_fin" timestamp with time zone,
  "tel_verifie" boolean DEFAULT false,
  "code_verif_email" text,
  "code_verif_tel" text,
  "code_verif_email_exp" timestamp with time zone,
  "code_verif_tel_exp" timestamp with time zone,
  "date_fin_pro" timestamp with time zone,
  "kyc_type" text,
  "kyc_numero" text,
  "compte_bloque" boolean DEFAULT false NOT NULL,
  "type_vendeur" text DEFAULT 'particulier'::text NOT NULL CHECK (type_vendeur = ANY (ARRAY['particulier'::text, 'entreprise'::text])),
  "pays_entreprise" text,
  "ville_entreprise" text,
  "telephone_entreprise" text,
  "email_entreprise" text,
  "ifu_entreprise" text,
  "rccm_entreprise" text,
  "gerant_prenom" text,
  "gerant_nom" text,
  "adresse_entreprise" text,
  "entreprise_statut_kyc" text DEFAULT 'non_soumis'::text NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE public."transactions" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "annonce_id" uuid,
  "acheteur_id" uuid,
  "vendeur_id" uuid,
  "montant_total" bigint NOT NULL,
  "commission_taux" numeric,
  "commission_montant" bigint,
  "vendeur_recoit" bigint,
  "frais_retrait_1pct" bigint,
  "statut_escrow" text DEFAULT 'en_attente_paiement'::text,
  "numero_colis" text,
  "photo_preuve_url" text,
  "video_preuve_url" text,
  "fedapay_transaction_id" text,
  "acheteur_a_confirme_recu" boolean DEFAULT false,
  "date_paiement" timestamp with time zone,
  "date_expedition" timestamp with time zone,
  "date_reception" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "commande_id" uuid,
  "fedapay_checkout_url" text,
  "fedapay_creation_token" uuid,
  "fedapay_creation_started_at" timestamp with time zone,
  "montant_articles" bigint,
  "frais_service_acheteur" bigint DEFAULT 0 NOT NULL,
  "frais_fedapay_total" bigint,
  "part_fedapay_rocyinter" bigint,
  "part_fedapay_vendeur" bigint,
  PRIMARY KEY ("id")
);

CREATE TABLE public."produits" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "nom" text NOT NULL,
  "prix" bigint NOT NULL,
  "description" text,
  "vendeur_email" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "ville" text,
  "photo_url" text,
  "photo" text,
  "boost" boolean DEFAULT false,
  "paiement" text,
  "statut" text DEFAULT 'en_ligne'::text,
  "nom_vendeur" text,
  "telephone_vendeur" text,
  "vendeur_id" uuid,
  "stock" text,
  "vues" text,
  "boost_fin" timestamp with time zone,
  "boost_debut" timestamp with time zone,
  "is_boosted" boolean DEFAULT false,
  "boost_gratuit" boolean DEFAULT false,
  "boost_actif" boolean DEFAULT false,
  "boost_paye" boolean DEFAULT false,
  "categorie" text,
  "titre" text,
  "prix_produit" numeric DEFAULT 0,
  "image_url" text,
  "photos" text[],
  "user_id" uuid,
  "date_creation" timestamp with time zone DEFAULT now(),
  "commission" numeric DEFAULT 0,
  "commission_rocy" numeric DEFAULT 0,
  "commission_pourcentage" numeric DEFAULT 0,
  "frais_service" numeric DEFAULT 0,
  "frais" numeric DEFAULT 0,
  "montant_vendeur" numeric DEFAULT 0,
  "total" numeric DEFAULT 0,
  "montant" numeric DEFAULT 0,
  "methode_paiement" text,
  "numero_paiement" text,
  "telephone" text,
  "date_expiration" timestamp with time zone,
  "date_fin" timestamp with time zone,
  "date_debut" timestamp with time zone,
  "expiration" timestamp with time zone,
  "expire_at" timestamp with time zone,
  "date_publication" timestamp with time zone DEFAULT now(),
  "duree_jours" integer DEFAULT 30,
  "duree" integer DEFAULT 30,
  "is_active" boolean DEFAULT true,
  "actif" boolean DEFAULT true,
  "visible" boolean DEFAULT true,
  "approuve" boolean DEFAULT false,
  "email_vendeur" text,
  "vendeur_nom" text,
  "vendeur_telephone" text,
  "vendeur_tel" text,
  "contact_vendeur" text,
  "email" text,
  "nom_complet" text,
  "adresse" text,
  "localisation" text,
  "quartier" text,
  "en_ligne" boolean DEFAULT true,
  "en_stock" boolean DEFAULT true,
  "disponible" boolean DEFAULT true,
  "publie" boolean DEFAULT true,
  "est_publie" boolean DEFAULT true,
  "est_booste" boolean DEFAULT false,
  "booste" boolean DEFAULT false,
  "est_en_ligne" boolean DEFAULT true,
  "vendu" boolean DEFAULT false,
  "reserve" boolean DEFAULT false,
  "frais_annonce" numeric DEFAULT 0,
  "frais_boost" numeric DEFAULT 0,
  "frais_booster" numeric DEFAULT 0,
  "cout_annonce" numeric DEFAULT 0,
  "cout_boost" numeric DEFAULT 0,
  "prix_annonce" numeric DEFAULT 0,
  "prix_boost" numeric DEFAULT 0,
  "montant_annonce" numeric DEFAULT 0,
  "montant_boost" numeric DEFAULT 0,
  "total_paye" numeric DEFAULT 0,
  "total_a_payer" numeric DEFAULT 0,
  "image" text,
  "images" text[],
  "image_urls" text[],
  "url_image" text,
  "lien_image" text,
  "fichier_image" text,
  "livraison" text,
  "mode_livraison" text,
  "type_livraison" text,
  "frais_livraison" numeric DEFAULT 0,
  "cout_livraison" numeric DEFAULT 0,
  "delai_livraison" text,
  "zone_livraison" text,
  "transporteur" text,
  "expediteur" text,
  "poids" numeric DEFAULT 0,
  "poids_kg" numeric DEFAULT 0,
  "photo_vendeur" text,
  "statut_vendeur" text DEFAULT 'gratuit'::text,
  "type_compte" text DEFAULT 'gratuit'::text,
  "abonnement" text DEFAULT 'gratuit'::text,
  "paiement_booster" text,
  "booster_paye" boolean DEFAULT false,
  "prix_booster" numeric DEFAULT 0,
  "date_boost" timestamp with time zone,
  "booster" boolean DEFAULT false,
  "boost_jusqua" timestamp with time zone,
  "boost_prix" integer DEFAULT 0,
  "boost_date" timestamp with time zone,
  "fin_pro_vendeur" timestamp with time zone,
  "statut_paiement" text DEFAULT 'non_requis'::text NOT NULL CHECK (statut_paiement = ANY (ARRAY['non_requis'::text, 'en_attente'::text, 'confirme'::text, 'echoue'::text, 'annule'::text])),
  "nom_entreprise" text,
  "type_vendeur" text DEFAULT 'particulier'::text NOT NULL CHECK (type_vendeur = ANY (ARRAY['particulier'::text, 'entreprise'::text])),
  PRIMARY KEY ("id")
);

ALTER TABLE public."produits" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."commandes" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "produit_id" bigint,
  "nom_produit" text,
  "vendeur_id" uuid,
  "acheteur_id" uuid,
  "nom_acheteur" text,
  "ville_acheteur" text,
  "nom_vendeur" text,
  "taille" text,
  "qty" integer DEFAULT 1,
  "prix" numeric,
  "commission" numeric,
  "total" numeric,
  "statut" text DEFAULT 'En attente'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "nom" text,
  "email_acheteur" text,
  "date_commande" timestamp with time zone DEFAULT now(),
  "montant_total" numeric,
  "frais_livraison_total" numeric DEFAULT 0,
  "frais_vendeur" numeric DEFAULT 0,
  "transporteur" text,
  "numero_colis" text,
  "preuve_envoi" text,
  "note_envoi" text,
  "date_envoi" timestamp with time zone,
  "montant_articles" bigint,
  "frais_service_acheteur" bigint DEFAULT 0 NOT NULL,
  "transporteur_autre" text,
  "telephone_livreur" text,
  "masquee_acheteur" boolean DEFAULT false NOT NULL,
  "masquee_acheteur_le" timestamp with time zone,
  PRIMARY KEY ("id")
);

CREATE TABLE public."messages" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "produit_id" bigint,
  "contenu" text,
  "type" text DEFAULT 'logistique'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "email_user" text,
  "produit_nom" text,
  "produit_photo" text,
  "media_url" text,
  "media_type" text,
  "auteur_email" text,
  "auteur_nom" text,
  "vendeur_id" text,
  "destinataire_id" text,
  "destinataire_email" text,
  "destinataire_nom" text,
  "lu" boolean DEFAULT false,
  "audio_url" text,
  "duree" integer DEFAULT 0,
  "ip_expediteur" text,
  "hash_audio" text,
  "supprime_par_user" boolean DEFAULT false,
  "auteur_id" uuid DEFAULT auth.uid(),
  PRIMARY KEY ("id")
);

ALTER TABLE public."messages" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."traces_rocy" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "produit_id" text,
  "email_user" text,
  "action" text,
  "page" text,
  "date_action" timestamp with time zone DEFAULT now(),
  "user_id" uuid,
  "niveau" text,
  "type_evenement" text,
  "source" text,
  "message" text,
  "details" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "request_id" text,
  PRIMARY KEY ("id")
);

CREATE TABLE public."rocy_collaborateurs" (
  "user_id" uuid NOT NULL,
  "role" text NOT NULL CHECK (role = ANY (ARRAY['admin_secondaire'::text, 'gestionnaire_annonces'::text, 'gestionnaire_commandes'::text, 'gestionnaire_financier'::text, 'service_client'::text])),
  "permissions" jsonb DEFAULT '{}'::jsonb NOT NULL CHECK (jsonb_typeof(permissions) = 'object'::text),
  "actif" boolean DEFAULT true NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("user_id")
);

CREATE TABLE public."rocy_suivi_livraisons" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "commande_id" uuid NOT NULL,
  "statut_suivi" text NOT NULL CHECK (statut_suivi = ANY (ARRAY['pris_en_charge'::text, 'en_transit'::text, 'tentative_livraison'::text, 'livre_transporteur'::text, 'incident'::text])),
  "preuve_livraison" text,
  "note" text,
  "auteur_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE public."rocy_confirmations_reception" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "commande_id" uuid NOT NULL UNIQUE,
  "acheteur_id" uuid NOT NULL,
  "confirmation" text DEFAULT 'reception_confirmee'::text NOT NULL CHECK (confirmation = 'reception_confirmee'::text),
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE public."rocy_litiges" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "commande_id" uuid NOT NULL,
  "transaction_id" uuid NOT NULL,
  "acheteur_id" uuid NOT NULL,
  "vendeur_id" uuid NOT NULL,
  "motif" text NOT NULL CHECK (length(TRIM(BOTH FROM motif)) > 0),
  "description" text NOT NULL CHECK (length(TRIM(BOTH FROM description)) > 0),
  "statut" text DEFAULT 'ouvert'::text NOT NULL CHECK (statut = ANY (ARRAY['ouvert'::text, 'en_examen'::text, 'resolu'::text, 'ferme'::text])),
  "decision" text CHECK (decision IS NULL OR (decision = ANY (ARRAY['acheteur_favorise'::text, 'vendeur_favorise'::text, 'accord_amiable'::text]))),
  "note_resolution" text,
  "traite_par" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone,
  PRIMARY KEY ("id")
);

CREATE TABLE public."rocy_litiges_instructions" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "litige_id" uuid NOT NULL,
  "auteur_id" uuid NOT NULL,
  "type_action" text NOT NULL CHECK (type_action = ANY (ARRAY['note_enquete'::text, 'demande_preuve'::text, 'reponse_partie'::text, 'preuve_examinee'::text, 'rapport_final'::text, 'proposition_solution'::text, 'complement'::text])),
  "contenu" text NOT NULL CHECK (length(TRIM(BOTH FROM contenu)) >= 3 AND length(TRIM(BOTH FROM contenu)) <= 10000),
  "solution_proposee" text CHECK (solution_proposee IS NULL OR (solution_proposee = ANY (ARRAY['acheteur_favorise'::text, 'vendeur_favorise'::text, 'accord_amiable'::text, 'aucune'::text]))),
  "references_preuves" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "etat_transmission" text,
  PRIMARY KEY ("id")
);

CREATE TABLE public."rocy_reglements_litiges" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "litige_id" uuid NOT NULL UNIQUE,
  "commande_id" uuid NOT NULL UNIQUE,
  "transaction_id" uuid NOT NULL,
  "acheteur_id" uuid NOT NULL,
  "vendeur_id" uuid NOT NULL,
  "mode_retenue" text NOT NULL CHECK (mode_retenue = ANY (ARRAY['commission'::text, 'frais_gestion'::text])),
  "prix_articles" bigint NOT NULL CHECK (prix_articles > 0),
  "taux_commission" numeric NOT NULL CHECK (taux_commission > 0::numeric AND taux_commission <= 100::numeric),
  "taux_retenue" numeric NOT NULL CHECK (taux_retenue > 0::numeric AND taux_retenue <= 100::numeric),
  "montant_retenu" bigint NOT NULL CHECK (montant_retenu >= 0),
  "remboursement_acheteur" bigint NOT NULL CHECK (remboursement_acheteur >= 0),
  "montant_vendeur" bigint NOT NULL CHECK (montant_vendeur >= 0),
  "retour_marchandise" boolean DEFAULT false NOT NULL,
  "remboursement_statut" text NOT NULL CHECK (remboursement_statut = ANY (ARRAY['non_requis'::text, 'a_effectuer'::text, 'declare_execute'::text])),
  "reference_remboursement" text,
  "preuve_remboursement" text,
  "remboursement_declare_par" uuid,
  "remboursement_declare_at" timestamp with time zone,
  "decision_par" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "retour_statut" text DEFAULT 'non_requis'::text NOT NULL CHECK (retour_statut = ANY (ARRAY['non_requis'::text, 'a_retourner'::text, 'retour_recu'::text])),
  "retour_reference" text,
  "retour_preuve" text,
  "retour_confirme_par" uuid,
  "retour_confirme_at" timestamp with time zone,
  "preuve_remboursement_path" text,
  "retour_preuve_path" text,
  PRIMARY KEY ("id")
);

CREATE POLICY messages_envoi_participants ON public.messages FOR INSERT TO authenticated WITH CHECK (true);

GRANT USAGE ON SCHEMA rocy_private TO authenticated;

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES
('messages','messages',false,15728640,ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav']),
('preuves_litiges','preuves_litiges',false,10485760,ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, public=EXCLUDED.public, file_size_limit=EXCLUDED.file_size_limit, allowed_mime_types=EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.rocy_a_permission(p_permission text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;

CREATE OR REPLACE FUNCTION public.rocy_mes_acces() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('est_admin_principal',false,'actif',true) $$;

CREATE OR REPLACE FUNCTION public.rocy_compte_est_bloque() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;

CREATE OR REPLACE FUNCTION public.rocy_pro_est_actif(p_vendeur_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;

CREATE OR REPLACE FUNCTION public.rocy_enregistrer_trace(p_niveau text,p_type_evenement text,p_source text,p_message text,p_details jsonb DEFAULT '{}'::jsonb,p_request_id text DEFAULT NULL::text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE v_id bigint;
BEGIN
 INSERT INTO public.traces_rocy(user_id,niveau,type_evenement,source,message,details,request_id,action,page)
 VALUES(auth.uid(),p_niveau,p_type_evenement,p_source,p_message,COALESCE(p_details,'{}'::jsonb),p_request_id,p_type_evenement,p_source)
 RETURNING id INTO v_id;
 RETURN v_id;
END;
$$;


-- Financial structures required to compile the manual-withdrawal RPCs.
-- The fixture contains no real withdrawal data and is used only for SQL validation.
CREATE TABLE IF NOT EXISTS public.retraits (
  id uuid PRIMARY KEY,
  vendeur_id uuid,
  user_id uuid,
  statut text,
  paiement_declare_at timestamptz,
  montant numeric
);

CREATE TABLE IF NOT EXISTS public.rocy_mouvements_vendeurs (
  id uuid PRIMARY KEY,
  retrait_id uuid,
  type_mouvement text,
  vendeur_id uuid,
  montant bigint,
  statut text
);


-- Public catalogue view and shipment RPC overloads used by the security smoke tests.
GRANT SELECT ON public.produits TO anon, authenticated;
CREATE POLICY produits_lecture_publique_anon ON public.produits
  FOR SELECT TO anon USING (statut='en_ligne');
CREATE POLICY produits_lecture_authentifiee ON public.produits
  FOR SELECT TO authenticated USING (
    statut='en_ligne' OR vendeur_id=auth.uid() OR user_id=auth.uid()
    OR public.rocy_a_permission('produits.lire')
  );
CREATE OR REPLACE VIEW public.rocy_catalogue_public WITH (security_invoker=true) AS
SELECT id,nom,prix,description,ville,photo,photos,categorie,nom_vendeur,created_at,
       boost_fin,boost_debut,fin_pro_vendeur,1::smallint AS priorite_catalogue,
       nom_entreprise,type_vendeur
FROM public.produits
WHERE statut='en_ligne';
GRANT SELECT ON public.rocy_catalogue_public TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.rocy_vendeur_declarer_expedition(
  uuid,text,text,text,text
) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE OR REPLACE FUNCTION public.rocy_vendeur_declarer_expedition(
  uuid,text,text,text,text,text,text
) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text,text,text) TO authenticated,service_role;


-- Legacy public announcements table: the migration must close these client policies.
CREATE TABLE IF NOT EXISTS public.annonces (
  id uuid PRIMARY KEY,
  titre text NOT NULL,
  vendeur_tel text,
  statut text
);
ALTER TABLE public.annonces ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.annonces TO anon;
CREATE POLICY "Tout le monde peut créer" ON public.annonces
  FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "Tout le monde peut voir" ON public.annonces
  FOR SELECT TO public USING (statut='actif');


-- Supplemental isolated fixtures for the public seller badge and carousel policy migrations.
ALTER TABLE public.commandes
  ADD COLUMN IF NOT EXISTS archivee_admin_par uuid;

CREATE TABLE IF NOT EXISTS public.rocy_carrousel_publicites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid,
  actif boolean NOT NULL DEFAULT false,
  debut_affichage timestamptz NOT NULL DEFAULT now(),
  fin_affichage timestamptz
);
ALTER TABLE public.rocy_carrousel_publicites ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.rocy_carrousel_publicites TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rocy_carrousel_publicites TO authenticated;

CREATE TABLE IF NOT EXISTS public.rocy_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auteur_id uuid NOT NULL,
  statut text NOT NULL DEFAULT 'publie',
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rocy_stories ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.rocy_story_vues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL,
  lecteur_id uuid NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (story_id, lecteur_id)
);
ALTER TABLE public.rocy_story_vues ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.rocy_stats_abonnement_vendeur(p_vendeur_id uuid)
RETURNS jsonb LANGUAGE sql STABLE
AS $$ SELECT '{"abonnes":0,"suivi":false}'::jsonb $$;

CREATE OR REPLACE FUNCTION public.rocy_stats_avis_vendeur(p_vendeur_id uuid)
RETURNS jsonb LANGUAGE sql STABLE
AS $$ SELECT '{"moyenne":0,"nombre_avis":0}'::jsonb $$;

CREATE OR REPLACE FUNCTION public.rocy_peut_gerer_publicites()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$ SELECT false $$;
REVOKE ALL ON FUNCTION public.rocy_peut_gerer_publicites() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rocy_peut_gerer_publicites() TO authenticated;

INSERT INTO public.profils (
  id, nom_complet, nom, nom_entreprise, type_vendeur,
  kyc_verifie, entreprise_statut_kyc, compte_bloque
)
VALUES
  ('00000000-0000-0000-0000-000000000101','Test particulier','Test particulier',NULL,'particulier',true,'non_soumis',false),
  ('00000000-0000-0000-0000-000000000102','Test entreprise','Test entreprise','Entreprise test','entreprise',false,'verifie',false)
ON CONFLICT (id) DO UPDATE SET
  type_vendeur=EXCLUDED.type_vendeur,
  kyc_verifie=EXCLUDED.kyc_verifie,
  entreprise_statut_kyc=EXCLUDED.entreprise_statut_kyc,
  compte_bloque=EXCLUDED.compte_bloque;
