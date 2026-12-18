BEGIN;
DROP POLICY IF EXISTS logs_lecture_admin ON public.logs;
REVOKE SELECT ON TABLE public.logs FROM authenticated;
COMMIT;