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
END;
$$;
