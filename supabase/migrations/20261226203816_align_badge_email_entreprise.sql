-- Keep the public company verification badge aligned with withdrawal checks:
-- company email must be verified in both the profile and Supabase Auth.
CREATE OR REPLACE FUNCTION public.rocy_boutique_publique(p_vendeur_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_profil jsonb;
  v_articles jsonb;
  v_avis jsonb;
  v_abonnements jsonb;
BEGIN
  IF p_vendeur_id IS NULL THEN
    RAISE EXCEPTION 'Identifiant vendeur invalide.';
  END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'nom', COALESCE(NULLIF(pr.nom_entreprise,''), NULLIF(pr.nom_complet,''), NULLIF(pr.nom,''), 'Vendeur ROCYINTER'),
    'type_vendeur', pr.type_vendeur,
    'photo_profil', pr.photo_profil,
    'pays', pr.pays,
    'ville', pr.ville,
    'created_at', pr.created_at,
    'vendeur_verifie',
      CASE
        WHEN pr.type_vendeur = 'entreprise' THEN
          COALESCE(pr.kyc_verifie, false)
          AND pr.kyc_statut = 'verifie'
          AND pr.tel_verifie IS TRUE
          AND NULLIF(BTRIM(pr.telephone), '') IS NOT NULL
          AND pr.email_verifie IS TRUE
          AND NULLIF(BTRIM(pr.email_entreprise), '') IS NOT NULL
          AND COALESCE(pr.email_technique, false) IS FALSE
          AND EXISTS (
            SELECT 1
            FROM auth.users au
            WHERE au.id = pr.id
              AND au.email_confirmed_at IS NOT NULL
              AND LOWER(COALESCE(au.email, '')) NOT LIKE '%@rocyinter.bj'
          )
          AND NULLIF(BTRIM(pr.ifu_entreprise), '') IS NOT NULL
          AND NULLIF(BTRIM(pr.rccm_entreprise), '') IS NOT NULL
          AND pr.entreprise_statut_kyc = 'verifie'
          AND dernier_ifu.statut = 'verifie'
          AND dernier_rccm.statut = 'verifie'
        ELSE
          COALESCE(pr.kyc_verifie, false)
          AND pr.kyc_statut = 'verifie'
          AND pr.tel_verifie IS TRUE
          AND NULLIF(BTRIM(pr.telephone), '') IS NOT NULL
      END
  )
  INTO v_profil
  FROM public.profils pr
  LEFT JOIN LATERAL (
    SELECT d.statut
    FROM public.rocy_documents_entreprise d
    WHERE d.user_id = pr.id AND d.document_type = 'ifu'
    ORDER BY d.soumis_le DESC, d.created_at DESC
    LIMIT 1
  ) dernier_ifu ON true
  LEFT JOIN LATERAL (
    SELECT d.statut
    FROM public.rocy_documents_entreprise d
    WHERE d.user_id = pr.id AND d.document_type = 'rccm'
    ORDER BY d.soumis_le DESC, d.created_at DESC
    LIMIT 1
  ) dernier_rccm ON true
  WHERE pr.id = p_vendeur_id
    AND pr.role = 'vendeur'
    AND COALESCE(pr.compte_bloque,false) = false;

  IF v_profil IS NULL THEN
    RAISE EXCEPTION 'Boutique introuvable ou indisponible.';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC), '[]'::jsonb)
  INTO v_articles
  FROM public.rocy_catalogue_public c
  JOIN public.produits p ON p.id = c.id
  WHERE COALESCE(p.vendeur_id,p.user_id) = p_vendeur_id;

  SELECT public.rocy_stats_abonnement_vendeur(p_vendeur_id)
  INTO v_abonnements;

  SELECT public.rocy_stats_avis_vendeur(p_vendeur_id)
  INTO v_avis;

  RETURN jsonb_build_object(
    'vendeur', v_profil,
    'articles', COALESCE(v_articles,'[]'::jsonb),
    'abonnements', COALESCE(v_abonnements,'{"abonnes":0,"suivi":false}'::jsonb),
    'avis', COALESCE(v_avis,'{"moyenne":0,"nombre_avis":0}'::jsonb)
  );
END;
$function$;
