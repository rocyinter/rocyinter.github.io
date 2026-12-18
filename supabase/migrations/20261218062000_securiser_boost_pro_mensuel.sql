ALTER FUNCTION public.rocy_utiliser_boost_pro_mensuel(bigint)
    SET search_path = pg_catalog, public, pg_temp;

REVOKE ALL ON FUNCTION public.rocy_utiliser_boost_pro_mensuel(bigint)
    FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rocy_utiliser_boost_pro_mensuel(bigint)
    TO authenticated;
