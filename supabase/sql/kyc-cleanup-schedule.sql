-- ROCYINTER : planification du nettoyage des dépôts KYC expirés.
-- Préparation uniquement : ce fichier n'a PAS été exécuté sur la production.
--
-- Prérequis :
-- 1) Déployer rocy-kyc-soumettre avec la RPC de validation HMAC Vault.
-- 2) Créer dans Vault les secrets nommés :
--      rocy_kyc_project_url
--      rocy_kyc_cleanup_hmac_secret
--    Le second doit contenir au moins 32 caractères aléatoires. Il reste uniquement dans Vault.
-- 3) Vérifier que pgcrypto est installé (extensions.hmac) et que pg_cron est actif.
--
-- Création manuelle des secrets (remplacer le placeholder localement, ne jamais le committer) :
-- select vault.create_secret('https://ahoxxzmdjxqvvpphxeow.supabase.co', 'rocy_kyc_project_url');
-- select vault.create_secret('<SECRET ALEATOIRE IDENTIQUE A KYC_CLEANUP_HMAC_SECRET>', 'rocy_kyc_cleanup_hmac_secret');
--
-- Générer le secret hors du dépôt, par exemple : openssl rand -hex 32
-- Le secret HMAC n'est pas configuré dans l'environnement Edge : la fonction le vérifie
-- côté PostgreSQL via rocy_kyc_verifier_signature_nettoyage et Vault.
--
-- L'extension crée son propre schéma net ; son installation est distincte de l'activation du job.
create extension if not exists pg_net with schema extensions;

do $schedule$
declare
  v_project_url text;
  v_hmac_secret text;
begin
  select decrypted_secret
    into v_project_url
    from vault.decrypted_secrets
   where name = 'rocy_kyc_project_url';

  select decrypted_secret
    into v_hmac_secret
    from vault.decrypted_secrets
   where name = 'rocy_kyc_cleanup_hmac_secret';

  if coalesce(v_project_url, '') = '' or coalesce(v_hmac_secret, '') = '' then
    raise exception 'Configuration Vault KYC incomplète : rocy_kyc_project_url et rocy_kyc_cleanup_hmac_secret sont requis.';
  end if;

  if length(v_hmac_secret) < 32 then
    raise exception 'Le secret HMAC KYC doit contenir au moins 32 caractères.';
  end if;

  perform cron.unschedule(jobid)
    from cron.job
   where jobname = 'rocy_kyc_nettoyage_15min';

  perform cron.schedule(
    'rocy_kyc_nettoyage_15min',
    '*/15 * * * *',
    $cron$
      do $run$
      declare
        v_timestamp text := floor(extract(epoch from clock_timestamp()))::bigint::text;
        v_secret text;
        v_signature text;
        v_url text;
      begin
        select decrypted_secret
          into v_secret
          from vault.decrypted_secrets
         where name = 'rocy_kyc_cleanup_hmac_secret';

        select decrypted_secret
          into v_url
          from vault.decrypted_secrets
         where name = 'rocy_kyc_project_url';

        if coalesce(v_secret, '') = '' or coalesce(v_url, '') = '' then
          raise exception 'Secrets Vault du nettoyage KYC indisponibles.';
        end if;

        v_signature := encode(
          extensions.hmac(v_timestamp || '.rocy-kyc-nettoyage-v1', v_secret, 'sha256'),
          'hex'
        );

        perform net.http_post(
          url := v_url || '/functions/v1/rocy-kyc-soumettre',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-rocy-kyc-timestamp', v_timestamp,
            'x-rocy-kyc-signature', v_signature
          ),
          body := '{"action":"nettoyer"}'::jsonb,
          timeout_milliseconds := 10000
        );
      end
      $run$;
    $cron$
  );
end
$schedule$;
