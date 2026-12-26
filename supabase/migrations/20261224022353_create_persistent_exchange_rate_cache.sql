create table if not exists public.rocy_taux_change_cache (
  base_code text primary key check (base_code = 'XOF'),
  rates jsonb not null,
  provider_updated_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  provider text not null default 'ExchangeRate-API',
  constraint rocy_taux_change_cache_rates_object check (jsonb_typeof(rates) = 'object')
);
comment on table public.rocy_taux_change_cache is 'Derniers taux de change validés, conservés côté serveur pour continuité de service.';
alter table public.rocy_taux_change_cache enable row level security;
revoke all on table public.rocy_taux_change_cache from public, anon, authenticated;
create or replace function public.rocy_lire_taux_change_cache()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'base_code', base_code,
    'rates', rates,
    'provider_updated_at', provider_updated_at,
    'fetched_at', fetched_at,
    'provider', provider
  )
  from public.rocy_taux_change_cache
  where base_code = 'XOF'
    and provider_updated_at >= now() - interval '36 hours'
    and provider_updated_at <= now() + interval '5 minutes'
  limit 1;
$$;
revoke all on function public.rocy_lire_taux_change_cache() from public;
grant execute on function public.rocy_lire_taux_change_cache() to anon, authenticated;
