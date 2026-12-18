-- ROCYINTER : rétablir la vérification téléphonique manuelle obligatoire avant tout retrait.
-- La fonction existante a été conservée ; on réactive son déclencheur et on retire
-- son exécution directe aux rôles API, car elle est réservée au rôle de déclencheur.

DROP TRIGGER IF EXISTS rocy_exiger_verification_tel_retrait
ON public.retraits;

CREATE TRIGGER rocy_exiger_verification_tel_retrait
BEFORE INSERT ON public.retraits
FOR EACH ROW
EXECUTE FUNCTION public.rocy_exiger_verification_tel_retrait();

REVOKE ALL ON FUNCTION public.rocy_exiger_verification_tel_retrait()
FROM PUBLIC, anon, authenticated, service_role;
