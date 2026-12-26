create or replace function public.rocy_taux_verifier_signature_refresh(
  p_timestamp text,
  p_signature text
)
returns boolean
language plpgsql
security definer
set search_path = public, vault, extensions, pg_temp
as $$
declare
  v_secret text;
  v_expected text;
  v_epoch bigint;
begin
  if coalesce(p_timestamp,'') !~ '^[0-9]{10}$'
     or coalesce(p_signature,'') !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  v_epoch := p_timestamp::bigint;
  if abs(extract(epoch from clock_timestamp())::bigint - v_epoch) > 300 then
    return false;
  end if;

  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'rocy_taux_refresh_hmac_secret'
   limit 1;

  if coalesce(v_secret,'') = '' then
    return false;
  end if;

  v_expected := encode(
    extensions.hmac(p_timestamp || '.rocy-taux-refresh-v1',v_secret,'sha256'),
    'hex'
  );
  return v_expected = lower(p_signature);
end;
$$;

revoke all on function public.rocy_taux_verifier_signature_refresh(text,text) from public, anon, authenticated;
grant execute on function public.rocy_taux_verifier_signature_refresh(text,text) to service_role;
