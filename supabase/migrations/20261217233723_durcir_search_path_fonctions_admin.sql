ALTER FUNCTION public.rocy_admin_avertir_utilisateur(uuid, text)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.rocy_admin_bannir_utilisateur(uuid, text)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.rocy_admin_changer_abonnement(uuid, text)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.rocy_admin_liste_profils()
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.rocy_attribuer_avantage_manuel_v2(uuid, text, integer, bigint, integer, integer, text, text)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.rocy_message_profil_existe(text)
  SET search_path = pg_catalog, public, pg_temp;