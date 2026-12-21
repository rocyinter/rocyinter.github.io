REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.rocy_catalogue_public FROM anon,authenticated;
GRANT SELECT ON public.rocy_catalogue_public TO anon,authenticated;
