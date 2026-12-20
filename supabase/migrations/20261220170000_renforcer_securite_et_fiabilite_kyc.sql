-- KYC lots 1 et 2 : journal des ouvertures de pièces et suivi des dépôts temporaires.
-- Tables internes : accès réservé aux Edge Functions via service_role.

create table if not exists public.rocy_kyc_document_acces_audit (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid references public.rocy_dossiers_kyc(id) on delete set null,
  acteur_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('ouverture_document')),
  resultat text not null check (resultat in ('en_cours', 'autorise', 'refuse', 'erreur')),
  created_at timestamptz not null default now()
);
create index if not exists rocy_kyc_document_acces_audit_created_idx on public.rocy_kyc_document_acces_audit (created_at desc);
create index if not exists rocy_kyc_document_acces_audit_dossier_idx on public.rocy_kyc_document_acces_audit (dossier_id, created_at desc);
alter table public.rocy_kyc_document_acces_audit enable row level security;
revoke all on public.rocy_kyc_document_acces_audit from public, anon, authenticated;
grant all on public.rocy_kyc_document_acces_audit to service_role;

create table if not exists public.rocy_kyc_depots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  object_path text not null unique,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'consomme', 'nettoye')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rocy_kyc_depots_chemin_proprietaire check (user_id is null or split_part(object_path, '/', 1) = user_id::text)
);
create index if not exists rocy_kyc_depots_expiration_idx on public.rocy_kyc_depots (statut, expires_at);
create index if not exists rocy_kyc_depots_user_idx on public.rocy_kyc_depots (user_id, created_at desc);
alter table public.rocy_kyc_depots enable row level security;
revoke all on public.rocy_kyc_depots from public, anon, authenticated;
grant all on public.rocy_kyc_depots to service_role;
