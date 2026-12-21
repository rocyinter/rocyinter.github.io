-- ROCYINTER — Proposition Supabase : refus d'une annonce non conforme après vérification
-- BROUILLON DE REVUE UNIQUEMENT.
-- NE PAS EXÉCUTER EN PRODUCTION.
-- Cette proposition n'a pas été exécutée ni testée sur une base de développement.
--
-- Périmètre autorisé par l'utilisateur :
--   * le vendeur publie normalement (publication immédiate inchangée) ;
--   * après contrôle, tout collaborateur actif ou l'administrateur principal peut
--     REFUSER une annonce non conforme, avec motif obligatoire ;
--   * le vendeur propriétaire peut corriger puis soumettre à nouveau son annonce ;
--     cette resoumission la remet en ligne immédiatement, sans validation préalable ;
--   * aucune validation préalable, aucun signalement ou autre workflow de modération
--     n'est ajouté ici.
--
-- Audit en lecture seule réalisé le 21/12/2026 :
--   * public.produits a RLS activé ;
--   * la lecture publique anon est limitée à statut = 'en_ligne' ;
--   * la lecture authenticated permet au vendeur de lire ses annonces et aux
--     collaborateurs autorisés de lire les annonces ;
--   * aucune policy UPDATE directe n'est définie sur public.produits ;
--   * rocy_admin_lister_produits_autorises() existe et exige produits.lire ;
--   * produits.refuser est déjà dans l'allowlist des permissions et attribué
--     au rôle gestionnaire_annonces ;
--   * public.traces_rocy et public.rocy_enregistrer_trace() permettent la traçabilité non financière ;
--   * rocy_acheteur_creer_commande() vérifie statut = 'en_ligne', mais ne verrouille
--     pas la ligne produit : le trigger proposé plus bas sérialise commande/refus.
--
-- Choix de sécurité :
--   * le refus passe uniquement par une RPC SECURITY DEFINER étroite ;
--   * auth.uid() est obligatoire ; l'administrateur principal ou un collaborateur
--     actif avec compte non bloqué est autorisé, quel que soit son rôle ;
--   * l'annonce doit être actuellement en_ligne ;
--   * une annonce associée à AU MOINS UNE commande existante est protégée contre
--     le refus par cette RPC, afin de ne pas perturber une commande ou son historique ;
--   * le refus change le statut, les champs de traçabilité et une empreinte interne
--     des champs éditables, afin d'exiger une vraie correction avant resoumission ;
--   * les paiements, boosts, prix, commandes et mouvements financiers ne sont pas modifiés ;
--   * motif_refus est lisible par le vendeur propriétaire via la policy SELECT existante ;
--   * la décision est inscrite dans les traces non financières, sans détourner l'historique réservé à la gestion des collaborateurs.
--
-- IMPORTANT — Conséquence fonctionnelle :
--   Une annonce refusée ne peut pas être réactivée par la sélection du quota gratuit
--   actuelle. Le vendeur doit corriger les champs puis appeler explicitement la RPC
--   rocy_vendeur_resoumettre_annonce(). Celle-ci applique le quota vendeur (5 annonces
--   gratuites en ligne, sauf PRO) et remet ensuite l'annonce en ligne immédiatement,
--   conformément à la règle de publication immédiate retenue par l'utilisateur.

-- ---------------------------------------------------------------------------
-- 0) Pré-vérifications : arrêter avant toute modification si le schéma attendu
--    ou la permission métier ne correspondent plus à l'audit.
-- ---------------------------------------------------------------------------
DO $preflight$
BEGIN
  IF to_regclass('public.produits') IS NULL
     OR to_regclass('public.commandes') IS NULL
     OR to_regclass('public.traces_rocy') IS NULL THEN
    RAISE EXCEPTION 'Pré-vérification refusée : table métier manquante.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'produits'
      AND c.relrowsecurity = true
  ) THEN
    RAISE EXCEPTION 'Pré-vérification refusée : RLS doit rester activé sur public.produits.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'commandes'
      AND column_name = 'produit_id'
      AND data_type = 'bigint'
  ) THEN
    RAISE EXCEPTION 'Pré-vérification refusée : commandes.produit_id bigint attendu.';
  END IF;

  IF to_regprocedure('public.rocy_mes_acces()') IS NULL
     OR to_regprocedure('public.rocy_compte_est_bloque()') IS NULL
     OR to_regprocedure('public.rocy_pro_est_actif(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Pré-vérification refusée : fonctions d''accès, de blocage ou de statut PRO absentes.';
  END IF;

  IF to_regclass('public.rocy_collaborateurs') IS NULL
     OR to_regclass('public.profils') IS NULL THEN
    RAISE EXCEPTION 'Pré-vérification refusée : tables collaborateurs/profils absentes.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='produits'
      AND column_name IN ('id','nom','titre','prix','prix_produit','ville',
        'categorie','description','photo','photo_url','photos','statut',
        'vendeur_id','user_id','vendeur_nom','nom_vendeur','created_at')
    GROUP BY table_name HAVING count(*)=17
  ) THEN
    RAISE EXCEPTION 'Pré-vérification refusée : colonnes nécessaires de public.produits absentes.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='profils'
      AND column_name='compte_bloque'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='rocy_collaborateurs'
      AND column_name IN ('user_id','actif')
    GROUP BY table_name HAVING count(*)=2
  ) THEN
    RAISE EXCEPTION 'Pré-vérification refusée : colonnes de contrôle des collaborateurs absentes.';
  END IF;

  IF to_regprocedure('public.rocy_enregistrer_trace(text,text,text,text,jsonb,text)') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema='public' AND table_name='traces_rocy'
         AND column_name IN ('user_id','niveau','type_evenement','source','message','details','date_action')
       GROUP BY table_name HAVING count(*)=7
     ) THEN
    RAISE EXCEPTION 'Pré-vérification refusée : fonction de trace ou table de traces incomplète.';
  END IF;
END;
$preflight$;

-- ---------------------------------------------------------------------------
-- 1) Champs de décision : raison visible par le vendeur propriétaire,
--    auteur et date conservés pour traçabilité.
-- ---------------------------------------------------------------------------
ALTER TABLE public.produits
  ADD COLUMN IF NOT EXISTS motif_refus text,
  ADD COLUMN IF NOT EXISTS refuse_par uuid,
  ADD COLUMN IF NOT EXISTS refuse_le timestamptz,
  ADD COLUMN IF NOT EXISTS empreinte_refus text;

-- Conserver une empreinte des seuls champs éditables pour exiger une modification
-- réelle après refus. Les métriques et autres champs techniques ne participent pas.
UPDATE public.produits p
SET empreinte_refus = pg_catalog.md5(
  pg_catalog.jsonb_build_object(
    'nom',p.nom,'titre',p.titre,'prix',p.prix,'prix_produit',p.prix_produit,
    'categorie',p.categorie,'ville',p.ville,'livraison',p.livraison,
    'description',p.description,'photo',p.photo,'photo_url',p.photo_url,
    'image',p.image,'photos',p.photos,'images',p.images,'image_urls',p.image_urls
  )::text
)
WHERE p.statut='refusee' AND p.empreinte_refus IS NULL;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'produits'
      AND c.conname = 'produits_motif_refus_longueur_check'
  ) THEN
    ALTER TABLE public.produits
      ADD CONSTRAINT produits_motif_refus_longueur_check
      CHECK (
        motif_refus IS NULL
        OR char_length(btrim(motif_refus)) BETWEEN 10 AND 1000
      );
  END IF;
END;
$constraint$;

COMMENT ON COLUMN public.produits.motif_refus IS
  'Motif communiqué au vendeur lorsque l’annonce a été refusée après vérification.';
COMMENT ON COLUMN public.produits.refuse_par IS
  'Identifiant Auth de l’administrateur ou collaborateur ayant refusé l’annonce.';
COMMENT ON COLUMN public.produits.refuse_le IS
  'Date et heure du refus de l’annonce.';
COMMENT ON COLUMN public.produits.empreinte_refus IS
  'Empreinte interne des champs éditables au moment du refus ; exige une correction avant resoumission.';

-- ---------------------------------------------------------------------------
-- 2) Garde de cohérence commande/refus.
--    La fonction de création de commande lit actuellement le produit sans FOR UPDATE.
--    Ce trigger verrouille la ligne produit avant d'accepter une commande :
--      - si la commande passe en premier, la RPC de refus attend puis voit la commande ;
--      - si le refus passe en premier, la commande attend puis constate statut=refusee.
--    Les anciennes lignes de commandes dont produit_id est NULL restent inchangées.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rocy_verifier_produit_avant_commande()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_statut text;
BEGIN
  IF NEW.produit_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.statut
  INTO v_statut
  FROM public.produits AS p
  WHERE p.id = NEW.produit_id
  FOR UPDATE;

  IF NOT FOUND OR v_statut IS DISTINCT FROM 'en_ligne' THEN
    RAISE EXCEPTION 'Cette annonce n’est plus disponible à la commande.';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_rocy_verifier_produit_avant_commande
  ON public.commandes;

CREATE TRIGGER trg_rocy_verifier_produit_avant_commande
BEFORE INSERT OR UPDATE OF produit_id
ON public.commandes
FOR EACH ROW
EXECUTE FUNCTION public.rocy_verifier_produit_avant_commande();

-- ---------------------------------------------------------------------------
-- 3) RPC de refus : seul point d'entrée autorisé pour cette décision.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rocy_admin_refuser_produit(
  p_id bigint,
  p_motif text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_produit public.produits%ROWTYPE;
  v_motif text;
  v_titre text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise.';
  END IF;

  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR EXISTS (
      SELECT 1 FROM public.rocy_collaborateurs c
      JOIN public.profils pr ON pr.id=c.user_id
      WHERE c.user_id=auth.uid() AND c.actif IS TRUE
        AND COALESCE(pr.compte_bloque,false)=false
    )
  ) THEN
    RAISE EXCEPTION 'Action réservée aux collaborateurs actifs.';
  END IF;

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'Identifiant de l’annonce obligatoire.';
  END IF;

  v_motif := NULLIF(btrim(p_motif), '');
  IF v_motif IS NULL OR char_length(v_motif) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Le motif du refus doit contenir entre 10 et 1000 caractères.';
  END IF;

  SELECT p.*
  INTO v_produit
  FROM public.produits AS p
  WHERE p.id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Annonce introuvable.';
  END IF;

  IF v_produit.statut IS DISTINCT FROM 'en_ligne' THEN
    RAISE EXCEPTION 'Seule une annonce actuellement en ligne peut être refusée.';
  END IF;

  IF v_produit.vendeur_id IS NULL AND v_produit.user_id IS NULL THEN
    RAISE EXCEPTION 'Annonce sans propriétaire identifié : refus automatique impossible.';
  END IF;

  -- Politique volontairement conservatrice : aucune annonce ayant déjà une
  -- commande liée n'est refusée par cette RPC, même si la commande est ancienne.
  IF EXISTS (
    SELECT 1
    FROM public.commandes AS c
    WHERE c.produit_id = p_id
  ) THEN
    RAISE EXCEPTION 'Cette annonce est liée à une commande. Vérification administrative nécessaire avant toute décision.';
  END IF;

  UPDATE public.produits AS p
  SET statut = 'refusee',
      motif_refus = v_motif,
      refuse_par = auth.uid(),
      refuse_le = pg_catalog.now(),
      empreinte_refus = pg_catalog.md5(
        pg_catalog.jsonb_build_object(
          'nom',v_produit.nom,'titre',v_produit.titre,'prix',v_produit.prix,
          'prix_produit',v_produit.prix_produit,'categorie',v_produit.categorie,
          'ville',v_produit.ville,'livraison',v_produit.livraison,
          'description',v_produit.description,'photo',v_produit.photo,
          'photo_url',v_produit.photo_url,'image',v_produit.image,
          'photos',v_produit.photos,'images',v_produit.images,'image_urls',v_produit.image_urls
        )::text
      )
  WHERE p.id = p_id
    AND p.statut = 'en_ligne';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Le statut de l’annonce a changé. Rechargez le dossier avant de réessayer.';
  END IF;

  v_titre := COALESCE(NULLIF(btrim(v_produit.titre), ''), v_produit.nom);

  PERFORM public.rocy_enregistrer_trace(
    'warning',
    'security_event',
    'admin:annonces',
    'Annonce refusée après vérification',
    pg_catalog.jsonb_build_object(
      'produit_id', p_id,
      'titre', v_titre,
      'vendeur_id', COALESCE(v_produit.vendeur_id, v_produit.user_id),
      'statut_avant', v_produit.statut,
      'statut_apres', 'refusee',
      'motif_refus', v_motif
    ),
    NULL
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'produit_id', p_id,
    'statut', 'refusee',
    'refuse_le', pg_catalog.now()
  );
END;
$function$;

-- Ne pas laisser cette RPC privilégiée accessible à anon ou à PUBLIC.
REVOKE ALL ON FUNCTION public.rocy_admin_refuser_produit(bigint, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_refuser_produit(bigint, text)
  TO authenticated;

-- La fonction de trigger n'est pas une API RPC destinée aux clients.
REVOKE ALL ON FUNCTION public.rocy_verifier_produit_avant_commande()
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4) Plan de tests obligatoire sur une branche Supabase de développement
--    AVANT toute autorisation de production.
-- ---------------------------------------------------------------------------
-- A. Vérifier que la publication existante crée toujours statut='en_ligne'
--    sans validation préalable.
-- B. Vérifier qu'un acheteur anonyme ne voit plus une annonce après statut='refusee'.
-- C. Vérifier que le vendeur propriétaire voit encore sa propre annonce et
--    peut lire motif_refus, refuse_par et refuse_le.
-- D. Vérifier qu'un autre vendeur ne peut pas lire l'annonce refusée.
-- E. Vérifier qu'un compte non collaborateur, même connecté, est refusé.
-- F. Vérifier que TOUS les rôles de collaborateurs actifs peuvent refuser une
--    annonce en ligne, même si leur rôle métier n'est pas gestionnaire_annonces.
-- G. Vérifier que motif vide, inférieur à 10 ou supérieur à 1000 caractères est rejeté.
-- H. Vérifier qu'une annonce déjà refusée ou en_pause_quota ne peut pas être refusée.
-- I. Vérifier qu'une annonce ayant une commande liée est protégée et non modifiée.
-- J. Vérifier qu'après refus, une nouvelle commande échoue même en cas de concurrence.
-- K. Vérifier que le journal administratif enregistre acteur, annonce, vendeur,
--    motif, statut avant/après, sans écrire dans le journal financier.
-- L. Vérifier que prix, photos, statut_paiement, boosts, commandes, transactions
--    et mouvements vendeurs restent strictement inchangés.
-- M. Vérifier que l'édition vendeur ne réactive pas seule l'annonce refusée ;
--    seule la RPC explicite de resoumission la remet en ligne après correction.
-- N. Vérifier que la liste de modération ne renvoie aucun e-mail, téléphone,
--    adresse privée, contact, donnée KYC ou information de paiement du vendeur.
-- O. Vérifier qu'un vendeur gratuit ne dépasse jamais cinq annonces en ligne
--    par resoumission et qu'un compte PRO actif n'est pas bloqué par ce quota.
-- P. Vérifier qu'une annonce refusée ne peut pas être resoumise sans modification
--    d'un champ éditable depuis le refus.
-- Q. Vérifier qu'une correction réelle (texte, prix, catégorie, livraison ou photo)
--    permet la resoumission si le quota et les autres contrôles sont respectés.
--

-- ---------------------------------------------------------------------------
-- 5) Liste dédiée : tous les collaborateurs actifs peuvent consulter les
--    annonces à vérifier et les annonces refusées, indépendamment de leur rôle.
-- ---------------------------------------------------------------------------
-- Le type de retour est volontairement limité aux champs nécessaires à la
-- vérification visuelle. Ne jamais retourner SETOF produits : cette table contient
-- notamment des e-mails, téléphones, contacts, données de paiement et coordonnées.
DROP FUNCTION IF EXISTS public.rocy_admin_lister_annonces_a_verifier();

CREATE FUNCTION public.rocy_admin_lister_annonces_a_verifier()
RETURNS TABLE (
  id bigint,
  nom text,
  titre text,
  prix bigint,
  prix_produit numeric,
  ville text,
  categorie text,
  description text,
  photo text,
  photo_url text,
  photos text[],
  statut text,
  motif_refus text,
  vendeur_nom text,
  nom_vendeur text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise.'; END IF;
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR EXISTS (
      SELECT 1 FROM public.rocy_collaborateurs c
      JOIN public.profils pr ON pr.id=c.user_id
      WHERE c.user_id=v_uid AND c.actif IS TRUE
        AND COALESCE(pr.compte_bloque,false)=false
    )
  ) THEN RAISE EXCEPTION 'Accès réservé aux collaborateurs actifs.'; END IF;

  RETURN QUERY
  SELECT p.id, p.nom, p.titre, p.prix, p.prix_produit, p.ville,
         p.categorie, p.description, p.photo, p.photo_url, p.photos,
         p.statut, p.motif_refus, p.vendeur_nom, p.nom_vendeur, p.created_at
  FROM public.produits p
  WHERE p.statut IN ('en_ligne','refusee')
  ORDER BY p.created_at DESC NULLS LAST
  LIMIT 500;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_admin_lister_annonces_a_verifier() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_annonces_a_verifier() TO authenticated;

-- ---------------------------------------------------------------------------
-- 6) Nouvelle soumission explicite par le vendeur après correction.
--    La remise en ligne suit la règle de publication immédiate ; aucune
--    validation préalable n'est introduite.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rocy_vendeur_resoumettre_annonce(p_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_pro boolean := false;
  v_nombre integer := 0;
  v_produit public.produits%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  IF public.rocy_compte_est_bloque() THEN RAISE EXCEPTION 'Compte bloqué.'; END IF;

  -- Verrouiller le profil avant le comptage pour sérialiser les resoumissions
  -- et éviter qu'un vendeur gratuit dépasse son quota par deux appels simultanés.
  SELECT p.role INTO v_role
  FROM public.profils p
  WHERE p.id=v_uid
  FOR UPDATE;
  IF NOT FOUND OR COALESCE(v_role,'') NOT IN ('vendeur','admin') THEN
    RAISE EXCEPTION 'Action réservée au vendeur propriétaire.';
  END IF;

  SELECT p.* INTO v_produit FROM public.produits p
  WHERE p.id=p_id AND (p.vendeur_id=v_uid OR p.user_id=v_uid)
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable ou accès non autorisé.'; END IF;
  IF v_produit.statut IS DISTINCT FROM 'refusee' THEN
    RAISE EXCEPTION 'Seule une annonce refusée peut être soumise à nouveau.';
  END IF;
  IF NULLIF(btrim(v_produit.nom),'') IS NULL OR v_produit.prix IS NULL
     OR v_produit.prix<=0 OR NULLIF(btrim(v_produit.ville),'') IS NULL THEN
    RAISE EXCEPTION 'Complétez le nom, le prix et la ville avant de soumettre à nouveau.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.commandes c WHERE c.produit_id=p_id) THEN
    RAISE EXCEPTION 'Cette annonce est liée à une commande et ne peut pas être resoumise automatiquement.';
  END IF;

  IF v_produit.empreinte_refus IS NULL OR
     v_produit.empreinte_refus IS NOT DISTINCT FROM pg_catalog.md5(
       pg_catalog.jsonb_build_object(
         'nom',v_produit.nom,'titre',v_produit.titre,'prix',v_produit.prix,
         'prix_produit',v_produit.prix_produit,'categorie',v_produit.categorie,
         'ville',v_produit.ville,'livraison',v_produit.livraison,
         'description',v_produit.description,'photo',v_produit.photo,
         'photo_url',v_produit.photo_url,'image',v_produit.image,
         'photos',v_produit.photos,'images',v_produit.images,'image_urls',v_produit.image_urls
       )::text
     ) THEN
    RAISE EXCEPTION 'Corrigez au moins un champ de l’annonce avant de la soumettre à nouveau.';
  END IF;

  v_pro := public.rocy_pro_est_actif(v_uid);
  IF NOT COALESCE(v_pro,false) THEN
    SELECT count(*)::integer INTO v_nombre
    FROM public.produits p
    WHERE p.statut='en_ligne'
      AND p.id<>p_id
      AND (p.vendeur_id=v_uid OR p.user_id=v_uid);
    IF v_nombre>=5 THEN
      RAISE EXCEPTION 'Limite gratuite atteinte : retirez une annonce de la publication ou passez PRO avant de soumettre à nouveau.';
    END IF;
  END IF;

  UPDATE public.produits p
  SET statut='en_ligne',motif_refus=NULL,refuse_par=NULL,refuse_le=NULL,empreinte_refus=NULL
  WHERE p.id=p_id AND (p.vendeur_id=v_uid OR p.user_id=v_uid);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La resoumission n’a pas pu être enregistrée. Rechargez vos annonces.';
  END IF;

  RETURN pg_catalog.jsonb_build_object('success',true,'produit_id',p_id,'statut','en_ligne');
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_vendeur_resoumettre_annonce(bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_resoumettre_annonce(bigint) TO authenticated;

-- Aucun test ci-dessus n'a été exécuté. Aucun changement Supabase n'a été appliqué.
