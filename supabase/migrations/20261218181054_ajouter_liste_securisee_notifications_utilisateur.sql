-- ROCYINTER : fournir aux utilisateurs leur centre de notifications.
-- Lecture limitée au destinataire authentifié ; le contenu technique interne
-- (donnees JSON) n'est pas exposé dans cette réponse.

CREATE OR REPLACE FUNCTION public.rocy_lister_mes_notifications(p_limite integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_resultat jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Connexion obligatoire.';
    END IF;

    IF p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 100 THEN
        RAISE EXCEPTION 'Limite invalide : choisir entre 1 et 100.';
    END IF;

    SELECT jsonb_build_object(
        'notifications',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', n.id,
                        'type', n.type,
                        'titre', n.titre,
                        'message', n.message,
                        'reference_type', n.reference_type,
                        'reference_id', n.reference_id,
                        'lu_at', n.lu_at,
                        'created_at', n.created_at
                    )
                    ORDER BY n.created_at DESC, n.id DESC
                )
                FROM (
                    SELECT id, type, titre, message, reference_type,
                           reference_id, lu_at, created_at
                    FROM public.notifications_utilisateurs
                    WHERE destinataire_id = v_uid
                    ORDER BY created_at DESC, id DESC
                    LIMIT p_limite
                ) n
            ),
            '[]'::jsonb
        ),
        'non_lues',
        (
            SELECT count(*)::integer
            FROM public.notifications_utilisateurs
            WHERE destinataire_id = v_uid
              AND lu_at IS NULL
        )
    )
    INTO v_resultat;

    RETURN v_resultat;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_lister_mes_notifications(integer)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_lister_mes_notifications(integer)
TO authenticated;
