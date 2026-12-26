REVOKE ALL ON FUNCTION public.rocy_publier_produit_multidevise(text,numeric,text,text,text,text,text,text,text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_modifier_produit_multidevise(bigint,text,numeric,text,text,text,text,text,text,text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_acheteur_creer_commande_multidevise(bigint,text,integer,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_publier_produit_multidevise(text,numeric,text,text,text,text,text,text,text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_modifier_produit_multidevise(bigint,text,numeric,text,text,text,text,text,text,text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_creer_commande_multidevise(bigint,text,integer,numeric,text) TO authenticated;
