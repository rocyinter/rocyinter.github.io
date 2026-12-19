CREATE TABLE IF NOT EXISTS public.rocy_auth_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL CHECK (action IN ('signup', 'login')),
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[0-9a-f]{64}$'),
  identifier_hash text NOT NULL CHECK (identifier_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rocy_auth_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rocy_auth_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.rocy_auth_rate_limits TO service_role;

CREATE INDEX IF NOT EXISTS rocy_auth_rate_limits_ip_idx
  ON public.rocy_auth_rate_limits (action, ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS rocy_auth_rate_limits_identifier_idx
  ON public.rocy_auth_rate_limits (action, identifier_hash, created_at DESC);

CREATE OR REPLACE FUNCTION public.rocy_auth_rate_limit(
  p_action text,
  p_ip_hash text,
  p_identifier_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_now timestamptz := now();
  v_ip_count integer;
  v_identifier_count integer;
BEGIN
  IF p_action NOT IN ('signup', 'login')
     OR p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$'
     OR p_identifier_hash IS NULL OR p_identifier_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('rocy-auth-ip:' || p_action || ':' || p_ip_hash, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('rocy-auth-id:' || p_action || ':' || p_identifier_hash, 0));

  DELETE FROM public.rocy_auth_rate_limits
  WHERE created_at < v_now - interval '24 hours';

  IF p_action = 'signup' THEN
    SELECT count(*) INTO v_ip_count
    FROM public.rocy_auth_rate_limits
    WHERE action = p_action AND ip_hash = p_ip_hash
      AND created_at >= v_now - interval '1 hour';

    SELECT count(*) INTO v_identifier_count
    FROM public.rocy_auth_rate_limits
    WHERE action = p_action AND identifier_hash = p_identifier_hash
      AND created_at >= v_now - interval '24 hours';

    IF v_ip_count >= 5 OR v_identifier_count >= 3 THEN
      RETURN false;
    END IF;
  ELSE
    SELECT count(*) INTO v_ip_count
    FROM public.rocy_auth_rate_limits
    WHERE action = p_action AND ip_hash = p_ip_hash
      AND created_at >= v_now - interval '1 hour';

    SELECT count(*) INTO v_identifier_count
    FROM public.rocy_auth_rate_limits
    WHERE action = p_action AND identifier_hash = p_identifier_hash
      AND created_at >= v_now - interval '1 hour';

    IF v_ip_count >= 30 OR v_identifier_count >= 8 THEN
      RETURN false;
    END IF;
  END IF;

  INSERT INTO public.rocy_auth_rate_limits(action, ip_hash, identifier_hash)
  VALUES (p_action, p_ip_hash, p_identifier_hash);

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.rocy_auth_rate_limit(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_auth_rate_limit(text, text, text) TO service_role;