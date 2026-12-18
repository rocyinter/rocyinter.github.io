-- La table de configuration des commissions reste lisible, mais non modifiable depuis les rôles API.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
ON TABLE public.commissions FROM anon, authenticated;
GRANT SELECT ON TABLE public.commissions TO anon, authenticated;

-- Table obsolète : vide, sans appel GitHub identifié, et incompatible avec le modèle
-- financier actuel (frais FedaPay à la charge de l'acheteur).
DROP TABLE public.rocy_frais_fedapay;

-- Cette fonction est uniquement un déclencheur interne ; elle ne doit pas être
-- appelable directement comme une fonction RPC.
REVOKE EXECUTE ON FUNCTION public.sauver_message_supprime()
FROM PUBLIC, anon, authenticated;
