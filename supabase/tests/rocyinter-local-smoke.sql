-- Smoke checks for the three mobile SQL changes on a disposable local Supabase stack.
DO $$
BEGIN
  IF to_regprocedure('public.rocy_acheteur_lister_mes_litiges()') IS NULL
     OR to_regprocedure('public.rocy_acheteur_lire_mon_litige(uuid)') IS NULL
     OR to_regprocedure('public.rocy_acheteur_ajouter_preuve_litige(uuid,text,text)') IS NULL
     OR to_regprocedure('public.rocy_acheteur_consulter_suivi_reglement_litige(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Buyer dispute RPCs missing';
  END IF;

  IF to_regprocedure('public.rocy_messagerie_protection_active()') IS NULL
     OR to_regprocedure('rocy_private.message_contient_coordonnees_interdites(text)') IS NULL
     OR to_regprocedure('rocy_private.verifier_coordonnees_message()') IS NULL THEN
    RAISE EXCEPTION 'Message protection functions missing';
  END IF;

  IF NOT rocy_private.message_contient_coordonnees_interdites('Contact: test@example.com')
     OR NOT rocy_private.message_contient_coordonnees_interdites('Appelez-moi au +229 90 12 34 56')
     OR NOT rocy_private.message_contient_coordonnees_interdites('Écrivez sur https://example.com/contact')
     OR rocy_private.message_contient_coordonnees_interdites('Bonjour, votre commande est prête.') THEN
    RAISE EXCEPTION 'Message filter smoke test failed';
  END IF;

  IF to_regprocedure('public.rocy_admin_refuser_produit(bigint,text)') IS NULL
     OR to_regprocedure('public.rocy_admin_lister_annonces_a_verifier()') IS NULL
     OR to_regprocedure('public.rocy_vendeur_resoumettre_annonce(bigint)') IS NULL THEN
    RAISE EXCEPTION 'Listing refusal/resubmission RPCs missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname='rocy_messages_guard_contact_info' AND NOT tgisinternal
  ) THEN RAISE EXCEPTION 'Message guard trigger missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname='trg_rocy_verifier_produit_avant_commande' AND NOT tgisinternal
  ) THEN RAISE EXCEPTION 'Order/listing consistency trigger missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='preuves_litiges_depot_acheteur'
  ) THEN RAISE EXCEPTION 'Buyer evidence upload policy missing'; END IF;

  IF position('reference_paiement=v_reference' in
       regexp_replace(pg_get_functiondef('public.rocy_admin_declarer_paiement_manuel(uuid,text,text,text)'::regprocedure), '\s+', '', 'g')) = 0 THEN
    RAISE EXCEPTION 'Manual payout reference is not copied to reference_paiement';
  END IF;

  IF position('rocy_journal_financier' in
       pg_get_functiondef('public.rocy_acheteur_confirmer_reception(uuid,text)'::regprocedure)) > 0
     OR position('rocy_historique_administratif' in
       pg_get_functiondef('public.rocy_acheteur_confirmer_reception(uuid,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Buyer receipt confirmation is not separated from the financial journal';
  END IF;

  IF position('rocy_journal_financier' in
       pg_get_functiondef('public.rocy_admin_changer_commande(uuid,text)'::regprocedure)) > 0
     OR position('rocy_historique_administratif' in
       pg_get_functiondef('public.rocy_admin_changer_commande(uuid,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Administrative order authorization is not separated from the financial journal';
  END IF;

  IF position('rocy_journal_financier' in
       pg_get_functiondef('public.rocy_vendeur_contester_retrait(uuid,text)'::regprocedure)) > 0
     OR position('rocy_historique_administratif' in
       pg_get_functiondef('public.rocy_vendeur_contester_retrait(uuid,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Seller withdrawal dispute is not separated from the financial journal';
  END IF;

  IF has_table_privilege('anon','public.produits','SELECT')
     OR NOT has_column_privilege('anon','public.produits','nom','SELECT')
     OR has_column_privilege('anon','public.produits','vendeur_email','SELECT')
     OR NOT has_table_privilege('anon','public.rocy_catalogue_public','SELECT') THEN
    RAISE EXCEPTION 'Anonymous product access is not restricted to public catalogue columns';
  END IF;

  IF has_function_privilege('authenticated','public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Legacy shipment RPC is still callable or secure shipment RPC is unavailable';
  END IF;
  IF has_table_privilege('anon','public.annonces','SELECT')
     OR has_table_privilege('authenticated','public.annonces','SELECT')
     OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='annonces'
       AND policyname IN ('Tout le monde peut créer','Tout le monde peut voir')) THEN
    RAISE EXCEPTION 'Legacy announcements table is still exposed to client roles';
  END IF;

  IF (SELECT c.relowner::regrole::text FROM pg_class c WHERE c.oid='public.rocy_catalogue_public'::regclass) <> 'postgres'
     OR NOT (SELECT c.reloptions @> ARRAY['security_invoker=true','security_barrier=true'] FROM pg_class c WHERE c.oid='public.rocy_catalogue_public'::regclass)
     OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='rocy_catalogue_public'
       AND column_name IN ('vendeur_id','user_id','vendeur_email','telephone_vendeur')) THEN
    RAISE EXCEPTION 'Public catalogue view owner, invoker mode, or projection is incorrect';
  END IF;

  IF has_function_privilege('anon','public.rocy_lire_vendeur_produit(bigint)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.rocy_lire_vendeur_produit(bigint)','EXECUTE') THEN
    RAISE EXCEPTION 'Seller identity RPC permissions are incorrect';
  END IF;

  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='produits'
      AND policyname='produits_lecture_authentifiee'
      AND qual ILIKE '%vendeur_id%' AND qual ILIKE '%user_id%'
      AND qual ILIKE '%rocy_a_permission%'
      AND qual NOT ILIKE '%statut%')
     OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='produits'
      AND policyname='produits_lecture_publique_anon' AND qual ILIKE '%en_ligne%') THEN
    RAISE EXCEPTION 'Product RLS still permits public reads of private product rows';
  END IF;
END;
$$;


-- Modernisation smoke checks: public seller verification and carousel policies/indexes.
DO $$
DECLARE
  v_particulier jsonb;
  v_entreprise jsonb;
BEGIN
  IF to_regprocedure('public.rocy_boutique_publique(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Public seller boutique RPC missing';
  END IF;
  v_particulier := public.rocy_boutique_publique('00000000-0000-0000-0000-000000000101');
  v_entreprise := public.rocy_boutique_publique('00000000-0000-0000-0000-000000000102');
  IF (v_particulier->'vendeur'->>'vendeur_verifie')::boolean IS DISTINCT FROM true
     OR (v_entreprise->'vendeur'->>'vendeur_verifie')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Public verification badge does not handle individual and business KYC';
  END IF;
  IF NOT (v_particulier ? 'avis') OR NOT (v_particulier ? 'abonnements')
     OR (v_particulier->'vendeur' ? 'piece_identite_url') THEN
    RAISE EXCEPTION 'Public boutique response lost reviews/followers or exposes private KYC data';
  END IF;

  IF to_regclass('public.idx_commandes_archivee_admin_par') IS NULL
     OR to_regclass('public.idx_rocy_carrousel_publicites_created_by') IS NULL
     OR to_regclass('public.idx_rocy_stories_auteur_id') IS NULL
     OR to_regclass('public.idx_rocy_story_vues_lecteur_id') IS NULL THEN
    RAISE EXCEPTION 'Foreign-key support indexes are missing';
  END IF;

  IF (SELECT count(*) FROM pg_policies
      WHERE schemaname='public' AND tablename='rocy_carrousel_publicites'
        AND cmd='SELECT' AND roles::text='{authenticated}') <> 1
     OR (SELECT count(*) FROM pg_policies
      WHERE schemaname='public' AND tablename='rocy_carrousel_publicites'
        AND cmd='SELECT' AND roles::text='{anon}') <> 1
     OR EXISTS (SELECT 1 FROM pg_policies
      WHERE schemaname='public' AND tablename='rocy_carrousel_publicites'
        AND cmd='ALL' AND roles::text='{authenticated}') THEN
    RAISE EXCEPTION 'Carousel SELECT policies overlap or public access is missing';
  END IF;

  IF has_function_privilege('anon','public.rocy_peut_gerer_publicites()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.rocy_peut_gerer_publicites()','EXECUTE') THEN
    RAISE EXCEPTION 'Carousel management permission function grants are incorrect';
  END IF;
END;
$$;
