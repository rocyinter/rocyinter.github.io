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


-- Prise atomique des dépôts expirés : évite que deux nettoyages traitent le même objet.
alter table public.rocy_kyc_depots drop constraint if exists rocy_kyc_depots_statut_check;
alter table public.rocy_kyc_depots add constraint rocy_kyc_depots_statut_check
  check (statut in ('en_attente', 'consomme', 'nettoye', 'nettoyage_en_cours'));

create or replace function public.rocy_kyc_prendre_depots_expires(p_limit integer default 25)
returns table(id uuid, object_path text)
language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Accès service interne uniquement.';
  end if;
  return query
  with candidats as (
    select d.id from public.rocy_kyc_depots d
    where (d.statut = 'en_attente' and d.expires_at <= now())
       or (d.statut = 'nettoyage_en_cours' and d.updated_at <= now() - interval '30 minutes')
    order by d.expires_at asc
    limit greatest(1, least(coalesce(p_limit, 25), 100))
    for update skip locked
  )
  update public.rocy_kyc_depots d
     set statut = 'nettoyage_en_cours', updated_at = now()
    from candidats c where d.id = c.id
  returning d.id, d.object_path;
end;
$function$;
revoke all on function public.rocy_kyc_prendre_depots_expires(integer) from public, anon, authenticated;
grant execute on function public.rocy_kyc_prendre_depots_expires(integer) to service_role;

-- Le verrou du dépôt et son passage à consomme sont atomiques avec l'enregistrement du dossier.
create or replace function public.rocy_kyc_enregistrer_soumission_chiffree_v2(
  p_user_id uuid, p_document_type text, p_document_path text, p_document_mime text,
  p_document_size bigint, p_ciphertext text, p_iv text, p_key_version text
)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare v_depot_id uuid; v_result jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Accès service interne uniquement.';
  end if;
  select d.id into v_depot_id from public.rocy_kyc_depots d
   where d.user_id = p_user_id and d.object_path = p_document_path
     and d.statut = 'en_attente' and d.expires_at > now()
   for update;
  if v_depot_id is null then
    raise exception 'Dépôt KYC expiré, déjà utilisé ou invalide.';
  end if;
  if p_ciphertext is null or length(p_ciphertext) > 12000
     or p_iv is null or length(p_iv) <> 16
     or p_key_version is distinct from 'v1' then
    raise exception 'Données chiffrées KYC invalides.';
  end if;
  v_result := public.rocy_kyc_enregistrer_soumission(
    p_user_id, p_document_type, p_document_path, p_document_mime, p_document_size
  );
  update public.rocy_dossiers_kyc
     set document_number_ciphertext = p_ciphertext,
         document_number_iv = p_iv,
         document_number_key_version = p_key_version,
         updated_at = now()
   where user_id = p_user_id;
  if not found then raise exception 'Dossier KYC non créé.'; end if;
  update public.rocy_kyc_depots set statut = 'consomme', updated_at = now()
   where id = v_depot_id;
  return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('statut', 'en_attente');
end;
$function$;
revoke all on function public.rocy_kyc_enregistrer_soumission_chiffree_v2(uuid,text,text,text,bigint,text,text,text) from public, anon, authenticated;
grant execute on function public.rocy_kyc_enregistrer_soumission_chiffree_v2(uuid,text,text,text,bigint,text,text,text) to service_role;

-- Annulation atomique d'un dépôt : empêche une annulation concurrente de supprimer
-- le fichier au moment où une soumission le rattache à un dossier.
create or replace function public.rocy_kyc_prendre_depot_pour_annulation(
  p_user_id uuid,
  p_object_path text
)
returns text
language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare v_depot_id uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Accès service interne uniquement.';
  end if;
  if p_user_id is null or p_object_path is null
     or p_object_path !~ ('^' || p_user_id::text || '/[0-9a-fA-F-]{36}/piece\\.(jpg|png|webp|pdf)$') then
    raise exception 'Chemin de dépôt invalide.';
  end if;

  select d.id into v_depot_id
    from public.rocy_kyc_depots d
   where d.user_id = p_user_id and d.object_path = p_object_path
   for update;

  if v_depot_id is null then
    return 'absent';
  end if;

  if exists (
    select 1 from public.rocy_dossiers_kyc d
     where d.user_id = p_user_id and d.document_path = p_object_path
  ) then
    update public.rocy_kyc_depots
       set statut = 'consomme', updated_at = now()
     where id = v_depot_id and statut in ('en_attente', 'nettoyage_en_cours');
    return 'consomme';
  end if;

  update public.rocy_kyc_depots
     set statut = 'nettoyage_en_cours', updated_at = now()
   where id = v_depot_id and statut = 'en_attente';

  if found then
    return 'annulation_autorisee';
  end if;
  return 'non_annulable';
end;
$function$;
revoke all on function public.rocy_kyc_prendre_depot_pour_annulation(uuid,text) from public, anon, authenticated;
grant execute on function public.rocy_kyc_prendre_depot_pour_annulation(uuid,text) to service_role;
