-- Avis vérifiés : dépôt réservé aux commandes dont la réception a été confirmée.
CREATE TABLE IF NOT EXISTS public.rocy_avis_vendeurs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commande_id uuid NOT NULL UNIQUE REFERENCES public.commandes(id) ON DELETE RESTRICT,
  produit_id bigint NOT NULL,
  acheteur_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  vendeur_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  nom_acheteur text NOT NULL,
  nom_article text NOT NULL,
  note smallint NOT NULL CHECK (note BETWEEN 1 AND 5),
  commentaire text CHECK (commentaire IS NULL OR char_length(commentaire) <= 2000),
  statut text NOT NULL DEFAULT 'publie' CHECK (statut IN ('publie','masque')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rocy_avis_acheteur_vendeur_different CHECK (acheteur_id <> vendeur_id)
);

CREATE INDEX IF NOT EXISTS idx_rocy_avis_vendeur_date
  ON public.rocy_avis_vendeurs (vendeur_id, created_at DESC)
  WHERE statut='publie';
CREATE INDEX IF NOT EXISTS idx_rocy_avis_acheteur_date
  ON public.rocy_avis_vendeurs (acheteur_id, created_at DESC);
ALTER TABLE public.rocy_avis_vendeurs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rocy_avis_vendeurs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_lister_avis_a_deposer()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_uid uuid := auth.uid(); v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'commande_id',c.id,'produit_id',c.produit_id,
    'vendeur_id',COALESCE(c.vendeur_id,t.vendeur_id),
    'nom_article',COALESCE(NULLIF(c.nom_produit,''),'Article acheté'),
    'nom_vendeur',COALESCE(NULLIF(c.nom_vendeur,''),'Vendeur ROCYINTER'),
    'reception_confirmee_le',r.created_at
  ) ORDER BY r.created_at DESC),'[]'::jsonb)
  INTO v_rows
  FROM public.rocy_confirmations_reception r
  JOIN public.commandes c ON c.id=r.commande_id
  JOIN public.transactions t ON t.commande_id=c.id
  WHERE r.acheteur_id=v_uid
    AND c.acheteur_id=v_uid
    AND t.date_paiement IS NOT NULL
    AND COALESCE(c.vendeur_id,t.vendeur_id) IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.rocy_avis_vendeurs a WHERE a.commande_id=c.id);
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_deposer_avis(
  p_commande_id uuid, p_note integer, p_commentaire text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_acheteur uuid;
  v_vendeur uuid;
  v_produit bigint;
  v_article text;
  v_nom text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion obligatoire.'; END IF;
  IF p_commande_id IS NULL OR p_note IS NULL OR p_note NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'La commande et une note entre 1 et 5 sont obligatoires.';
  END IF;
  IF p_commentaire IS NOT NULL AND char_length(btrim(p_commentaire)) > 2000 THEN
    RAISE EXCEPTION 'Le commentaire ne peut pas dépasser 2 000 caractères.';
  END IF;
  SELECT c.acheteur_id, COALESCE(c.vendeur_id,t.vendeur_id), c.produit_id,
         COALESCE(NULLIF(c.nom_produit,''),'Article acheté')
    INTO v_acheteur,v_vendeur,v_produit,v_article
  FROM public.commandes c
  JOIN public.transactions t ON t.commande_id=c.id
  JOIN public.rocy_confirmations_reception r ON r.commande_id=c.id
  WHERE c.id=p_commande_id
    AND r.acheteur_id=v_uid
    AND c.acheteur_id=v_uid
    AND t.date_paiement IS NOT NULL
  FOR UPDATE OF c;
  IF NOT FOUND OR v_acheteur IS DISTINCT FROM v_uid OR v_vendeur IS NULL THEN
    RAISE EXCEPTION 'Seul l’acheteur peut évaluer un article dont la réception est confirmée.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rocy_avis_vendeurs WHERE commande_id=p_commande_id) THEN
    RAISE EXCEPTION 'Un avis a déjà été déposé pour cette commande.';
  END IF;
  SELECT COALESCE(NULLIF(btrim(p.nom_complet),''),NULLIF(btrim(p.nom),''),'Acheteur ROCYINTER')
    INTO v_nom FROM public.profils p WHERE p.id=v_uid;
  v_nom := COALESCE(v_nom,'Acheteur ROCYINTER');
  INSERT INTO public.rocy_avis_vendeurs(
    commande_id,produit_id,acheteur_id,vendeur_id,nom_acheteur,nom_article,note,commentaire
  ) VALUES (
    p_commande_id,v_produit,v_uid,v_vendeur,v_nom,v_article,p_note,NULLIF(btrim(p_commentaire),'')
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_stats_avis_vendeur(p_vendeur_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'moyenne',COALESCE(round(avg(note)::numeric,2),0),
    'nombre_avis',count(*)::integer,
    'repartition',jsonb_build_object(
      '5',count(*) FILTER(WHERE note=5),
      '4',count(*) FILTER(WHERE note=4),
      '3',count(*) FILTER(WHERE note=3),
      '2',count(*) FILTER(WHERE note=2),
      '1',count(*) FILTER(WHERE note=1)
    )
  )
  FROM public.rocy_avis_vendeurs
  WHERE vendeur_id=p_vendeur_id AND statut='publie';
$function$;

CREATE OR REPLACE FUNCTION public.rocy_lister_avis_public_vendeur(p_vendeur_id uuid,p_limite integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_rows jsonb;
BEGIN
  IF p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Limite invalide.'; END IF;
  SELECT COALESCE(jsonb_agg(x),'[]'::jsonb) INTO v_rows FROM (
    SELECT jsonb_build_object('nom_acheteur','Acheteur vérifié','nom_article',nom_article,
      'note',note,'commentaire',commentaire,'created_at',created_at) AS x
    FROM public.rocy_avis_vendeurs
    WHERE vendeur_id=p_vendeur_id AND statut='publie'
    ORDER BY created_at DESC LIMIT p_limite
  ) q;
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lister_vendeurs_notes()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_rows jsonb;
BEGIN
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR public.rocy_a_permission('commandes.lire')
  ) THEN RAISE EXCEPTION 'Accès réservé aux administrateurs autorisés.'; END IF;

  SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'moyenne')::numeric DESC,(x->>'nombre_avis')::integer DESC),'[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'vendeur_id',a.vendeur_id,
      'nom_vendeur',COALESCE(NULLIF(p.nom_entreprise,''),NULLIF(p.nom_complet,''),NULLIF(p.nom,''),'Vendeur ROCYINTER'),
      'photo_profil',p.photo_profil,
      'moyenne',round(avg(a.note)::numeric,2),
      'nombre_avis',count(*)::integer,
      'date_dernier_avis',max(a.created_at)
    ) x
    FROM public.rocy_avis_vendeurs a
    LEFT JOIN public.profils p ON p.id=a.vendeur_id
    WHERE a.statut='publie'
    GROUP BY a.vendeur_id,p.nom_entreprise,p.nom_complet,p.nom,p.photo_profil
  ) s;
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_lire_avis_vendeur(p_vendeur_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_rows jsonb; v_stats jsonb; v_nom text;
BEGIN
  IF NOT (
    COALESCE((public.rocy_mes_acces()->>'est_admin_principal')::boolean,false)
    OR public.rocy_a_permission('commandes.lire')
  ) THEN RAISE EXCEPTION 'Accès réservé aux administrateurs autorisés.'; END IF;

  SELECT COALESCE(NULLIF(p.nom_entreprise,''),NULLIF(p.nom_complet,''),NULLIF(p.nom,''),'Vendeur ROCYINTER')
  INTO v_nom FROM public.profils p WHERE p.id=p_vendeur_id;
  SELECT public.rocy_stats_avis_vendeur(p_vendeur_id) INTO v_stats;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'avis_id',a.id,'commande_id',a.commande_id,'produit_id',a.produit_id,
    'nom_acheteur',a.nom_acheteur,'acheteur_id',a.acheteur_id,
    'nom_article',a.nom_article,'note',a.note,'commentaire',a.commentaire,
    'created_at',a.created_at
  ) ORDER BY a.created_at DESC),'[]'::jsonb)
  INTO v_rows FROM public.rocy_avis_vendeurs a
  WHERE a.vendeur_id=p_vendeur_id AND a.statut='publie';
  RETURN jsonb_build_object('vendeur_id',p_vendeur_id,'nom_vendeur',COALESCE(v_nom,'Vendeur ROCYINTER'),
    'statistiques',COALESCE(v_stats,'{}'::jsonb),'avis',COALESCE(v_rows,'[]'::jsonb));
END;
$function$;

-- Expose uniquement les statistiques agrégées dans le dossier public du vendeur.
CREATE OR REPLACE FUNCTION public.rocy_boutique_publique(p_vendeur_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_profil jsonb; v_articles jsonb; v_stats jsonb; v_avis jsonb; v_abonnements jsonb;
BEGIN
  IF p_vendeur_id IS NULL THEN RAISE EXCEPTION 'Identifiant vendeur invalide.'; END IF;
  SELECT jsonb_build_object(
    'id',pr.id,
    'nom',COALESCE(NULLIF(pr.nom_entreprise,''),NULLIF(pr.nom_complet,''),NULLIF(pr.nom,''),'Vendeur ROCYINTER'),
    'type_vendeur',pr.type_vendeur,'photo_profil',pr.photo_profil,'pays',pr.pays,'ville',pr.ville,
    'created_at',pr.created_at
  ) INTO v_profil
  FROM public.profils pr WHERE pr.id=p_vendeur_id AND COALESCE(pr.compte_bloque,false)=false;
  IF v_profil IS NULL THEN RAISE EXCEPTION 'Boutique introuvable ou indisponible.'; END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC),'[]'::jsonb)
  INTO v_articles
  FROM public.rocy_catalogue_public c
  JOIN public.produits p ON p.id=c.id
  WHERE COALESCE(p.vendeur_id,p.user_id)=p_vendeur_id;

  SELECT public.rocy_stats_abonnement_vendeur(p_vendeur_id) INTO v_abonnements;
  SELECT public.rocy_stats_avis_vendeur(p_vendeur_id) INTO v_avis;
  RETURN jsonb_build_object('vendeur',v_profil,'articles',COALESCE(v_articles,'[]'::jsonb),
    'abonnements',COALESCE(v_abonnements,'{"abonnes":0,"suivi":false}'::jsonb),
    'avis',COALESCE(v_avis,'{"moyenne":0,"nombre_avis":0}'::jsonb));
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_acheteur_lister_avis_a_deposer() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.rocy_acheteur_deposer_avis(uuid,integer,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.rocy_stats_avis_vendeur(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rocy_lister_avis_public_vendeur(uuid,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rocy_admin_lister_vendeurs_notes() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.rocy_admin_lire_avis_vendeur(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.rocy_boutique_publique(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_lister_avis_a_deposer() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_deposer_avis(uuid,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_stats_avis_vendeur(uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_lister_avis_public_vendeur(uuid,integer) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_vendeurs_notes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lire_avis_vendeur(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_boutique_publique(uuid) TO anon,authenticated;
