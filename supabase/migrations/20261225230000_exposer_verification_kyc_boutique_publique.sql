-- Exposer uniquement le booléen de vérification KYC dans les données publiques de boutique.
-- Ne pas exposer les pièces, statuts détaillés, ni données privées du profil.
CREATE OR REPLACE FUNCTION public.rocy_boutique_publique(p_vendeur_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE v_profil jsonb; v_articles jsonb; v_stats jsonb;
BEGIN
  IF p_vendeur_id IS NULL THEN RAISE EXCEPTION 'Identifiant vendeur invalide.'; END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'nom', COALESCE(NULLIF(pr.nom_entreprise,''), NULLIF(pr.nom_complet,''), NULLIF(pr.nom,''), 'Vendeur ROCYINTER'),
    'type_vendeur', pr.type_vendeur,
    'photo_profil', pr.photo_profil,
    'pays', pr.pays,
    'ville', pr.ville,
    'created_at', pr.created_at,
    'kyc_verifie', COALESCE(pr.kyc_verifie, false)
  )
  INTO v_profil
  FROM public.profils pr
  WHERE pr.id = p_vendeur_id
    AND COALESCE(pr.compte_bloque,false) = false;

  IF v_profil IS NULL THEN RAISE EXCEPTION 'Boutique introuvable ou indisponible.'; END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC), '[]'::jsonb)
  INTO v_articles
  FROM public.rocy_catalogue_public c
  JOIN public.produits p ON p.id = c.id
  WHERE COALESCE(p.vendeur_id,p.user_id) = p_vendeur_id;

  SELECT public.rocy_stats_abonnement_vendeur(p_vendeur_id) INTO v_stats;
  RETURN jsonb_build_object(
    'vendeur', v_profil,
    'articles', COALESCE(v_articles,'[]'::jsonb),
    'abonnements', COALESCE(v_stats,'{"abonnes":0,"suivi":false}'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_boutique_publique(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rocy_boutique_publique(uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
