-- ROCYINTER: verification telephonique manuelle et protection des numeros KYC.
-- Les numeros de piece ne sont jamais stockes en clair.
ALTER TABLE public.rocy_dossiers_kyc
  ADD COLUMN IF NOT EXISTS document_number_ciphertext text,
  ADD COLUMN IF NOT EXISTS document_number_iv text,
  ADD COLUMN IF NOT EXISTS document_number_key_version text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='rocy_kyc_numero_chiffre_coherent') THEN
    ALTER TABLE public.rocy_dossiers_kyc
      ADD CONSTRAINT rocy_kyc_numero_chiffre_coherent
      CHECK (
        (document_number_ciphertext IS NULL AND document_number_iv IS NULL AND document_number_key_version IS NULL)
        OR
        (document_number_ciphertext IS NOT NULL AND document_number_iv IS NOT NULL AND document_number_key_version IS NOT NULL)
      );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.rocy_verifications_telephone (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  telephone_demande text NOT NULL CHECK (length(trim(telephone_demande)) BETWEEN 6 AND 40),
  statut text NOT NULL DEFAULT 'en_attente'
    CHECK (statut IN ('en_attente','verifie','refuse','annule')),
  demande_le timestamptz NOT NULL DEFAULT now(),
  traite_le timestamptz,
  traite_par uuid REFERENCES auth.users(id),
  note_decision text
);
CREATE INDEX IF NOT EXISTS rocy_verif_tel_user_date_idx
  ON public.rocy_verifications_telephone(user_id, demande_le DESC);
CREATE INDEX IF NOT EXISTS rocy_verif_tel_statut_date_idx
  ON public.rocy_verifications_telephone(statut, demande_le DESC);
ALTER TABLE public.rocy_verifications_telephone ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rocy_verifications_telephone FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.rocy_kyc_acces_identite_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id uuid REFERENCES public.rocy_dossiers_kyc(id) ON DELETE SET NULL,
  acteur_id uuid REFERENCES auth.users(id),
  legal_reference text,
  justification text,
  resultat text NOT NULL CHECK (resultat IN ('autorise','refuse','erreur')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rocy_kyc_acces_audit_dossier_date_idx
  ON public.rocy_kyc_acces_identite_audit(dossier_id, created_at DESC);
ALTER TABLE public.rocy_kyc_acces_identite_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rocy_kyc_acces_identite_audit FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rocy_configuration_permissions_collaborateur()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
SELECT jsonb_build_object(
 'permissions_autorisees', jsonb_build_array(
  'produits.lire','produits.valider','produits.refuser','produits.signaler',
  'commandes.lire','commandes.modifier','livraisons.lire','livraisons.modifier',
  'paiements.lire','commissions.lire','fonds.lire','retraits.lire','retraits.modifier',
  'retraits.refuser','retraits.declarer_paiement_manuel','retraits.preuves.lire',
  'remboursements.traiter','journal_financier.lire','messages.lire','messages.repondre',
  'reclamations.lire','reclamations.traiter','litiges.lire','litiges.traiter','litiges.instruire',
  'avantages.lire','avantages.attribuer','paiements.verifier','kyc.gerer','telephones.verifier'
 ),
 'permissions_par_role', jsonb_build_object(
  'gestionnaire_annonces',jsonb_build_object(
   'produits.lire',true,'produits.valider',true,'produits.refuser',true,'produits.signaler',true
  ),
  'gestionnaire_commandes',jsonb_build_object(
   'commandes.lire',true,'commandes.modifier',true,'livraisons.lire',true,'livraisons.modifier',true
  ),
  'gestionnaire_financier',jsonb_build_object(
   'paiements.lire',true,'commissions.lire',true,'fonds.lire',true,'retraits.lire',true,
   'retraits.modifier',true,'retraits.refuser',true,'retraits.declarer_paiement_manuel',true,
   'retraits.preuves.lire',true,'journal_financier.lire',true,'remboursements.traiter',true,
   'litiges.lire',true,'litiges.traiter',true,'avantages.lire',true,'avantages.attribuer',true,
   'paiements.verifier',true,'kyc.gerer',true,'telephones.verifier',true
  ),
  'service_client',jsonb_build_object(
   'messages.lire',true,'messages.repondre',true,'reclamations.lire',true,'reclamations.traiter',true,
   'litiges.lire',true,'litiges.instruire',true,'avantages.lire',true,
   'kyc.gerer',true,'telephones.verifier',true
  )
 )
);
$$;

CREATE OR REPLACE FUNCTION public.rocy_demander_verification_telephone()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_uid uuid := auth.uid(); v_tel text; v_id uuid;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
 SELECT trim(telephone) INTO v_tel FROM public.profils WHERE id=v_uid AND role='vendeur' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cette demande est réservée aux vendeurs.'; END IF;
 IF v_tel IS NULL OR length(v_tel)<6 OR length(v_tel)>40 THEN
  RAISE EXCEPTION 'Enregistre un numéro de téléphone valide dans ton profil avant de demander sa vérification.';
 END IF;
 UPDATE public.rocy_verifications_telephone
 SET statut='annule',traite_le=now(),note_decision='Remplacée par une nouvelle demande.'
 WHERE user_id=v_uid AND statut='en_attente';
 INSERT INTO public.rocy_verifications_telephone(user_id,telephone_demande)
 VALUES(v_uid,v_tel) RETURNING id INTO v_id;
 RETURN jsonb_build_object('success',true,'demande_id',v_id,'statut','en_attente');
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_demander_verification_telephone() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_demander_verification_telephone() TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_lister_verifications_telephone()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_result jsonb;
BEGIN
 IF NOT public.rocy_a_permission('telephones.verifier') THEN RAISE EXCEPTION 'Permission de vérification téléphonique requise.'; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
  'id',v.id,'user_id',v.user_id,'telephone',v.telephone_demande,'statut',v.statut,
  'demande_le',v.demande_le,'traite_le',v.traite_le,'traite_par',v.traite_par,
  'nom',COALESCE(p.nom_complet,p.nom),'email',p.email
 ) ORDER BY v.demande_le DESC),'[]'::jsonb)
 INTO v_result
 FROM (
  SELECT * FROM public.rocy_verifications_telephone
  WHERE statut IN ('en_attente','verifie','refuse')
  ORDER BY demande_le DESC LIMIT 300
 ) v
 LEFT JOIN public.profils p ON p.id=v.user_id;
 RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_lister_verifications_telephone() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_lister_verifications_telephone() TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_traiter_verification_telephone(
 p_id uuid,p_decision text,p_note text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_uid uuid:=auth.uid(); v_demande public.rocy_verifications_telephone%ROWTYPE; v_tel text;
BEGIN
 IF v_uid IS NULL OR NOT public.rocy_a_permission('telephones.verifier') THEN
  RAISE EXCEPTION 'Permission de vérification téléphonique requise.';
 END IF;
 IF p_decision NOT IN ('verifie','refuse') THEN RAISE EXCEPTION 'Décision invalide.'; END IF;
 IF p_note IS NOT NULL AND length(trim(p_note))>1000 THEN RAISE EXCEPTION 'Note trop longue.'; END IF;
 SELECT * INTO v_demande FROM public.rocy_verifications_telephone WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR v_demande.statut<>'en_attente' THEN RAISE EXCEPTION 'Demande introuvable ou déjà traitée.'; END IF;
 SELECT trim(telephone) INTO v_tel FROM public.profils WHERE id=v_demande.user_id FOR UPDATE;
 IF v_tel IS DISTINCT FROM v_demande.telephone_demande THEN
  UPDATE public.rocy_verifications_telephone SET statut='annule',traite_le=now(),traite_par=v_uid,
   note_decision='Le numéro du profil a changé avant le contrôle.'
  WHERE id=p_id;
  RETURN jsonb_build_object('success',false,'statut','annule','message','Le numéro a changé. Le vendeur doit soumettre une nouvelle demande.');
 END IF;
 UPDATE public.rocy_verifications_telephone
 SET statut=p_decision,traite_le=now(),traite_par=v_uid,note_decision=NULLIF(trim(p_note),'')
 WHERE id=p_id;
 UPDATE public.profils SET tel_verifie=(p_decision='verifie') WHERE id=v_demande.user_id;
 RETURN jsonb_build_object('success',true,'statut',p_decision);
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_traiter_verification_telephone(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_traiter_verification_telephone(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rocy_invalider_verification_tel_avant_changement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
 IF NEW.telephone IS DISTINCT FROM OLD.telephone THEN NEW.tel_verifie:=false; END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS rocy_invalider_tel_avant_changement ON public.profils;
CREATE TRIGGER rocy_invalider_tel_avant_changement
BEFORE UPDATE OF telephone ON public.profils
FOR EACH ROW EXECUTE FUNCTION public.rocy_invalider_verification_tel_avant_changement();

CREATE OR REPLACE FUNCTION public.rocy_annuler_demandes_tel_obsoletes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
 IF NEW.telephone IS DISTINCT FROM OLD.telephone THEN
  UPDATE public.rocy_verifications_telephone
  SET statut='annule',traite_le=now(),note_decision='Numéro modifié dans le profil.'
  WHERE user_id=NEW.id AND statut='en_attente';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS rocy_annuler_demandes_tel_obsoletes ON public.profils;
CREATE TRIGGER rocy_annuler_demandes_tel_obsoletes
AFTER UPDATE OF telephone ON public.profils
FOR EACH ROW EXECUTE FUNCTION public.rocy_annuler_demandes_tel_obsoletes();

CREATE OR REPLACE FUNCTION public.rocy_exiger_verification_tel_retrait()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_tel text;
BEGIN
 IF auth.uid() IS NOT NULL AND auth.uid()=NEW.vendeur_id THEN
  SELECT trim(telephone) INTO v_tel FROM public.profils WHERE id=NEW.vendeur_id;
  IF v_tel IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.rocy_verifications_telephone vt
   WHERE vt.user_id=NEW.vendeur_id AND vt.telephone_demande=v_tel AND vt.statut='verifie'
  ) THEN
   RAISE EXCEPTION 'Retrait impossible : le numéro actuel doit avoir été vérifié manuellement.';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS rocy_exiger_verification_tel_retrait ON public.retraits;
CREATE TRIGGER rocy_exiger_verification_tel_retrait
BEFORE INSERT ON public.retraits
FOR EACH ROW EXECUTE FUNCTION public.rocy_exiger_verification_tel_retrait();

CREATE OR REPLACE FUNCTION public.rocy_kyc_enregistrer_soumission_chiffree(
 p_user_id uuid,p_document_type text,p_document_path text,p_document_mime text,p_document_size bigint,
 p_ciphertext text,p_iv text,p_key_version text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
DECLARE v_result jsonb; v_dossier uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Accès service interne uniquement.'; END IF;
 IF p_ciphertext IS NULL OR length(p_ciphertext)>12000
    OR p_iv IS NULL OR length(p_iv)>128
    OR p_key_version IS DISTINCT FROM 'v1' THEN
  RAISE EXCEPTION 'Données chiffrées KYC invalides.';
 END IF;
 v_result:=public.rocy_kyc_enregistrer_soumission(
  p_user_id,p_document_type,p_document_path,p_document_mime,p_document_size
 );
 SELECT id INTO v_dossier FROM public.rocy_dossiers_kyc WHERE user_id=p_user_id FOR UPDATE;
 IF v_dossier IS NULL THEN RAISE EXCEPTION 'Dossier KYC non créé.'; END IF;
 UPDATE public.rocy_dossiers_kyc
 SET document_number_ciphertext=p_ciphertext,document_number_iv=p_iv,
     document_number_key_version=p_key_version,updated_at=now()
 WHERE id=v_dossier;
 RETURN jsonb_build_object('dossier_id',v_dossier,'statut','en_attente');
END;
$$;
REVOKE ALL ON FUNCTION public.rocy_kyc_enregistrer_soumission_chiffree(uuid,text,text,text,bigint,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_kyc_enregistrer_soumission_chiffree(uuid,text,text,text,bigint,text,text,text) TO service_role;
