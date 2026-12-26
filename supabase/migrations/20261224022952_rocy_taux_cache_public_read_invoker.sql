do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public'
      and tablename='rocy_taux_change_cache'
      and policyname='rocy_taux_cache_public_read'
  ) then
    create policy rocy_taux_cache_public_read
      on public.rocy_taux_change_cache
      for select
      to anon, authenticated
      using (
        base_code = 'XOF'
        and provider_updated_at >= now() - interval '36 hours'
        and provider_updated_at <= now() + interval '5 minutes'
      );
  end if;
end
$$;

grant select on public.rocy_taux_change_cache to anon, authenticated;
alter function public.rocy_lire_taux_change_cache() security invoker;
