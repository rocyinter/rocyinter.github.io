-- Validation de la signature HMAC du nettoyage KYC à partir du secret Vault.
-- Le secret ne transite jamais vers le code Edge ni vers les journaux.
create or replace function public.rocy_kyc_verifier_signature_nettoyage(
  p_timestamp text,
  p_signature text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, vault, extensions, pg_temp
as $function$
declare
  v_secret text;
  v_timestamp bigint;
  v_expected text;
begin
  if auth.role() is distinct from 'service_role' then
    return false;
  end if;

  if p_timestamp is null
     or p_timestamp !~ '^[0-9]{10}$'
     or p_signature is null
     or p_signature !~ '^[0-9a-fA-F]{64}$' then
    return false;
  end if;

  v_timestamp := p_timestamp::bigint;
  if abs(extract(epoch from clock_timestamp())::bigint - v_timestamp) > 300 then
    return false;
  end if;

  select decrypted_secret
    into v_secret
    from vault.decrypted_secrets
   where name = 'rocy_kyc_cleanup_hmac_secret';

  if coalesce(length(v_secret), 0) < 32 then
    return false;
  end if;

  v_expected := encode(
    extensions.hmac(
      p_timestamp || '.rocy-kyc-nettoyage-v1',
      v_secret,
      'sha256'
    ),
    'hex'
  );

  return lower(p_signature) = lower(v_expected);
exception
  when others then
    raise warning 'Validation de signature KYC impossible.';
    return false;
end;
$function$;

revoke all on function public.rocy_kyc_verifier_signature_nettoyage(text, text) from public, anon, authenticated;
grant execute on function public.rocy_kyc_verifier_signature_nettoyage(text, text) to service_role;
