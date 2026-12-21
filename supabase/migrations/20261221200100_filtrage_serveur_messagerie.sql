-- ROCYINTER — Proposition de protection serveur de la messagerie
-- Statut : PROPOSITION UNIQUEMENT — ne pas exécuter en production sans autorisation distincte.
-- Objectif : appliquer côté PostgreSQL le même blocage des coordonnées que le site,
-- afin qu'un client modifié ou une requête directe ne puisse pas contourner le contrôle.
--
-- Audit préalable effectué en lecture seule :
--   * table : public.messages (RLS activée, colonne contenu de type text)
--   * INSERT policy : messages_envoi_participants (participants + produit + compte non bloqué)
--   * SELECT policy : messages_lecture_participants
--   * bucket privé : storage.buckets.id = 'messages', limite 15 MiB
--   * stockage : politiques Storage existantes liées aux participants et aux chemins produit/uid
--   * filtre actuel du site : séquences de 8 chiffres, WhatsApp, Facebook, @, wa.me,
--     +229, +234, Telegram, Snapchat et instagram.com.
--
-- Cette proposition ne modifie aucune policy RLS ou Storage, aucun bucket,
-- aucune donnée de message et aucune fonction métier existante.

-- 1. Préconditions : arrêter explicitement si le schéma audité a changé.
DO $preflight$
BEGIN
  IF to_regclass('public.messages') IS NULL THEN
    RAISE EXCEPTION 'Précondition ROCYINTER : public.messages est introuvable.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.messages'::regclass AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Précondition ROCYINTER : RLS doit rester activée sur public.messages.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'messages'
      AND column_name = 'contenu'
      AND data_type = 'text'
  ) THEN
    RAISE EXCEPTION 'Précondition ROCYINTER : la colonne public.messages.contenu doit exister en text.';
  END IF;

  IF NOT has_schema_privilege('authenticated', 'rocy_private', 'USAGE') THEN
    RAISE EXCEPTION 'Précondition ROCYINTER : authenticated doit conserver USAGE sur rocy_private pour les fonctions déjà utilisées par RLS.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'messages'
      AND policyname = 'messages_envoi_participants'
      AND cmd = 'INSERT'
  ) THEN
    RAISE EXCEPTION 'Précondition ROCYINTER : policy messages_envoi_participants absente ou modifiée.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'messages'
      AND public = false
      AND file_size_limit = 15728640
  ) THEN
    RAISE EXCEPTION 'Précondition ROCYINTER : bucket privé messages ou sa limite de 15 MiB a changé.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_namespace WHERE nspname = 'rocy_private'
  ) THEN
    RAISE EXCEPTION 'Précondition ROCYINTER : schéma rocy_private introuvable.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'rocy_private'
      AND p.proname = 'message_contient_coordonnees_interdites'
      AND pg_get_function_identity_arguments(p.oid) <> 'p_texte text'
  ) THEN
    RAISE EXCEPTION 'Précondition ROCYINTER : une fonction homonyme existe avec une signature différente.';
  END IF;
END;
$preflight$;

-- 2. Fonction pure de détection.
-- SECURITY INVOKER : aucune élévation de privilèges et aucune lecture de table.
CREATE OR REPLACE FUNCTION rocy_private.message_contient_coordonnees_interdites(
  p_texte text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT CASE
    WHEN p_texte IS NULL OR btrim(p_texte) = '' THEN false
    ELSE
      p_texte ~ '[0-9]{8,}'
      OR p_texte ~ '(^|[^0-9])[0-9]{2}([[:space:].-]?[0-9]{2}){3}([^0-9]|$)'
      OR position('whatsapp' IN lower(p_texte)) > 0
      OR position('facebook' IN lower(p_texte)) > 0
      OR position('@' IN p_texte) > 0
      OR position('wa.me' IN lower(p_texte)) > 0
      OR position('+229' IN p_texte) > 0
      OR position('+234' IN p_texte) > 0
      OR position('telegram' IN lower(p_texte)) > 0
      OR position('snapchat' IN lower(p_texte)) > 0
      OR position('instagram.com' IN lower(p_texte)) > 0
      OR p_texte ~* '(https?://|www\.|t\.me/|bit\.ly/|tinyurl\.com/)'
  END;
$function$;

-- La fonction ne lit aucune donnée privée. Son exécution est limitée aux comptes connectés.
REVOKE ALL ON FUNCTION rocy_private.message_contient_coordonnees_interdites(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rocy_private.message_contient_coordonnees_interdites(text)
  TO authenticated;

-- 3. Tests unitaires sans insertion ni modification de données.
DO $tests$
BEGIN
  IF NOT rocy_private.message_contient_coordonnees_interdites('Appelez-moi au 97000000') THEN
    RAISE EXCEPTION 'Test échoué : numéro de téléphone non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('Appelez-moi au 97 00 00 00') THEN
    RAISE EXCEPTION 'Test échoué : numéro espacé non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('Appelez-moi au 97-00-00-00') THEN
    RAISE EXCEPTION 'Test échoué : numéro avec séparateurs non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('contact@example.com') THEN
    RAISE EXCEPTION 'Test échoué : adresse e-mail non détectée.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('Écris-moi sur WhatsApp') THEN
    RAISE EXCEPTION 'Test échoué : WhatsApp non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('Mon Facebook est ...') THEN
    RAISE EXCEPTION 'Test échoué : Facebook non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('Lien wa.me/229...') THEN
    RAISE EXCEPTION 'Test échoué : lien wa.me non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('Telegram') THEN
    RAISE EXCEPTION 'Test échoué : Telegram non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('Snapchat') THEN
    RAISE EXCEPTION 'Test échoué : Snapchat non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('instagram.com/compte') THEN
    RAISE EXCEPTION 'Test échoué : Instagram non détecté.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('https://example.com/contact') THEN
    RAISE EXCEPTION 'Test échoué : URL HTTPS non détectée.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('www.example.com/contact') THEN
    RAISE EXCEPTION 'Test échoué : URL www non détectée.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('t.me/compte') THEN
    RAISE EXCEPTION 'Test échoué : URL t.me non détectée.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('bit.ly/abc123') THEN
    RAISE EXCEPTION 'Test échoué : URL bit.ly non détectée.';
  END IF;
  IF NOT rocy_private.message_contient_coordonnees_interdites('tinyurl.com/abc123') THEN
    RAISE EXCEPTION 'Test échoué : URL tinyurl non détectée.';
  END IF;
  IF rocy_private.message_contient_coordonnees_interdites('Bonjour, votre commande est prête.') THEN
    RAISE EXCEPTION 'Test échoué : message normal rejeté.';
  END IF;
  IF rocy_private.message_contient_coordonnees_interdites('Le prix est de 25 000 FCFA.') THEN
    RAISE EXCEPTION 'Test échoué : prix normal rejeté.';
  END IF;
END;
$tests$;

-- 4. Fonction de déclencheur : refuse uniquement le texte interdit.
-- Les messages texte, photos, vidéos et audios restent pris en charge.
CREATE OR REPLACE FUNCTION rocy_private.verifier_coordonnees_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $trigger$
BEGIN
  IF rocy_private.message_contient_coordonnees_interdites(NEW.contenu) THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Les numéros, e-mails et coordonnées externes ne sont pas autorisés dans les messages ROCYINTER.';
  END IF;

  RETURN NEW;
END;
$trigger$;

REVOKE ALL ON FUNCTION rocy_private.verifier_coordonnees_message()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rocy_private.verifier_coordonnees_message()
  TO authenticated;

-- 5. Déclencheur idempotent. Le trigger de suppression existant est conservé.
DROP TRIGGER IF EXISTS rocy_messages_guard_contact_info ON public.messages;

CREATE TRIGGER rocy_messages_guard_contact_info
BEFORE INSERT OR UPDATE OF contenu
ON public.messages
FOR EACH ROW
EXECUTE FUNCTION rocy_private.verifier_coordonnees_message();

-- 6. Contrôle final non destructif.
DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgrelid = 'public.messages'::regclass
      AND tgname = 'rocy_messages_guard_contact_info'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Le déclencheur de protection des messages est absent.';
  END IF;
END;
$verify$;

-- 7. Indicateur en lecture seule utilisé par l'application mobile.
-- Tant que le déclencheur n'est pas effectivement actif, l'application garde
-- l'envoi de messages désactivé. Cet indicateur ne remplace jamais le trigger.
CREATE OR REPLACE FUNCTION public.rocy_messagerie_protection_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $status$
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS t
    JOIN pg_catalog.pg_class AS c ON c.oid=t.tgrelid
    JOIN pg_catalog.pg_namespace AS n ON n.oid=c.relnamespace
    JOIN pg_catalog.pg_proc AS p ON p.oid=t.tgfoid
    JOIN pg_catalog.pg_namespace AS pn ON pn.oid=p.pronamespace
    WHERE n.nspname='public'
      AND c.relname='messages'
      AND t.tgname='rocy_messages_guard_contact_info'
      AND t.tgenabled IN ('O','A')
      AND NOT t.tgisinternal
      AND pn.nspname='rocy_private'
      AND p.proname='verifier_coordonnees_message'
  );
$status$;

REVOKE ALL ON FUNCTION public.rocy_messagerie_protection_active()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_messagerie_protection_active()
  TO authenticated;

-- Tests d'intégration à réaliser dans un environnement de développement avant toute production :
--   A. Un acheteur connecté envoie un message normal au vendeur : accepté.
--   B. Le vendeur répond au même fil : accepté.
--   C. Un acheteur tente d'insérer un numéro, e-mail ou réseau social par REST direct : refusé.
--   D. Même test depuis l'application mobile : refusé côté serveur.
--   E. Texte normal accompagné d'une photo, vidéo ou note audio : accepté.
--   F. Un utilisateur non participant tente d'envoyer ou de lire un message : toujours refusé par RLS.
--   G. Les médias privés restent lisibles uniquement par les participants autorisés.
--
-- Limite connue : ce contrôle analyse le texte de la colonne contenu. Il ne fait pas d'OCR
-- ni de transcription automatique des images, vidéos ou audios. Ne pas présenter cette
-- protection comme une détection des coordonnées intégrées dans les fichiers multimédias.
