-- ROCYINTER Dɔ̀kùn : migration initiale.
create table if not exists public.rocy_dokun_comptes(user_id uuid primary key references auth.users(id) on delete cascade,code_parrainage text not null unique,points_solde integer not null default 0 check(points_solde>=0),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table if not exists public.rocy_dokun_parrainages(id uuid primary key default gen_random_uuid(),parrain_id uuid not null references auth.users(id) on delete restrict,filleul_id uuid not null unique references auth.users(id) on delete restrict,code_utilise text not null,created_at timestamptz not null default now(),constraint rocy_dokun_pas_auto_parrainage check(parrain_id<>filleul_id));
create table if not exists public.rocy_dokun_mouvements(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete restrict,parrainage_id uuid references public.rocy_dokun_parrainages(id) on delete restrict,evenement text not null check(evenement in ('compte_verifie','premiere_annonce_approuvee','premiere_vente_terminee','activite_30_jours','premiere_commande_recue','deuxieme_commande_recue','recompense_utilisee','regularisation_admin','annulation_fraude')),points integer not null,sens text not null check(sens in ('credit','debit')),reference_type text,reference_id text,cle_idempotence text not null unique,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
create index if not exists rocy_dokun_mouvements_user_date_idx on public.rocy_dokun_mouvements(user_id,created_at desc);
create index if not exists rocy_dokun_parrainages_parrain_idx on public.rocy_dokun_parrainages(parrain_id,created_at desc);
alter table public.rocy_dokun_comptes enable row level security; alter table public.rocy_dokun_parrainages enable row level security; alter table public.rocy_dokun_mouvements enable row level security;
create policy "dokun compte lecture proprietaire" on public.rocy_dokun_comptes for SELECT to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "dokun mouvements lecture proprietaire" on public.rocy_dokun_mouvements for SELECT to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "dokun parrainage lecture parties" on public.rocy_dokun_parrainages for SELECT to authenticated using (((parrain_id = ( SELECT auth.uid() AS uid)) OR (filleul_id = ( SELECT auth.uid() AS uid))));
CREATE OR REPLACE FUNCTION public.rocy_dokun_apres_reception_commande()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare v_commande public.commandes%rowtype; v_nb integer;
begin
  select * into v_commande from public.commandes where id=new.commande_id;
  if not found then return new; end if;

  if exists(select 1 from public.transactions t
    where t.commande_id=new.commande_id and t.date_paiement is not null
      and t.statut_escrow in ('fonds_bloques','fonds_liberes','termine','complete')) then

    if v_commande.vendeur_id is not null then
      if not exists(select 1 from public.rocy_dokun_mouvements
        where user_id=v_commande.vendeur_id and evenement='premiere_vente_terminee'
          and sens='credit' and details->>'role_recompense'='filleul') then
        perform public.rocy_dokun_attribuer_evenement(
          v_commande.vendeur_id,'premiere_vente_terminee','commande',new.commande_id::text
        );
      end if;
    end if;

    select count(*) into v_nb
    from public.rocy_confirmations_reception r
    join public.commandes c on c.id=r.commande_id
    join public.transactions t on t.commande_id=c.id and t.date_paiement is not null
    where c.acheteur_id=new.acheteur_id
      and t.statut_escrow in ('fonds_bloques','fonds_liberes','termine','complete');

    if v_nb=1 then
      perform public.rocy_dokun_attribuer_evenement(new.acheteur_id,'premiere_commande_recue','commande',new.commande_id::text);
    elsif v_nb=2 then
      perform public.rocy_dokun_attribuer_evenement(new.acheteur_id,'deuxieme_commande_recue','commande',new.commande_id::text);
    end if;
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.rocy_dokun_apres_validation_annonce()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if old.statut='en_attente_validation' and new.statut='en_ligne' then
    perform public.rocy_dokun_attribuer_evenement(
      coalesce(new.vendeur_id,new.user_id),'premiere_annonce_approuvee','produit',new.id::text
    );
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.rocy_dokun_apres_verification_compte()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if public.rocy_dokun_est_compte_verifie(new.id) then
    perform public.rocy_dokun_attribuer_evenement(new.id,'compte_verifie','profil',new.id::text);
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.rocy_dokun_attribuer_evenement(p_user_id uuid, p_evenement text, p_reference_type text DEFAULT NULL::text, p_reference_id text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_filleul integer := 0;
  v_parrain integer := 0;
  v_parrainage uuid;
  v_parrain_id uuid;
  v_cle text;
  v_inserted integer;
begin
  if p_user_id is null then return; end if;
  case p_evenement
    when 'compte_verifie' then v_filleul:=20; v_parrain:=100;
    when 'premiere_annonce_approuvee' then v_filleul:=20; v_parrain:=50;
    when 'premiere_vente_terminee' then v_filleul:=50; v_parrain:=100;
    when 'activite_30_jours' then v_filleul:=25; v_parrain:=50;
    when 'premiere_commande_recue' then v_filleul:=25; v_parrain:=75;
    when 'deuxieme_commande_recue' then v_filleul:=25; v_parrain:=50;
    else raise exception 'Événement Dɔ̀kùn inconnu.';
  end case;

  v_cle := p_user_id::text || ':' || p_evenement;
  insert into public.rocy_dokun_mouvements(
    user_id,evenement,points,sens,reference_type,reference_id,cle_idempotence,details
  ) values (
    p_user_id,p_evenement,v_filleul,'credit',p_reference_type,p_reference_id,
    v_cle || ':filleul',jsonb_build_object('role_recompense','filleul')
  ) on conflict(cle_idempotence) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    update public.rocy_dokun_comptes
       set points_solde=points_solde+v_filleul,updated_at=now()
     where user_id=p_user_id;
  end if;

  select id,parrain_id into v_parrainage,v_parrain_id
  from public.rocy_dokun_parrainages where filleul_id=p_user_id;
  if v_parrain_id is not null then
    insert into public.rocy_dokun_mouvements(
      user_id,parrainage_id,evenement,points,sens,reference_type,reference_id,cle_idempotence,details
    ) values (
      v_parrain_id,v_parrainage,p_evenement,v_parrain,'credit',p_reference_type,p_reference_id,
      v_cle || ':parrain',jsonb_build_object('role_recompense','parrain','filleul_id',p_user_id)
    ) on conflict(cle_idempotence) do nothing;
    get diagnostics v_inserted = row_count;
    if v_inserted = 1 then
      update public.rocy_dokun_comptes
         set points_solde=points_solde+v_parrain,updated_at=now()
       where user_id=v_parrain_id;
    end if;
  end if;
end;
$function$


CREATE OR REPLACE FUNCTION public.rocy_dokun_creer_compte()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
declare v_code text; v_parrain_code text; v_parrain_id uuid;
begin
  loop
    v_code := upper(substr(encode(gen_random_bytes(8),'hex'),1,8));
    exit when not exists(select 1 from public.rocy_dokun_comptes where code_parrainage=v_code);
  end loop;
  insert into public.rocy_dokun_comptes(user_id,code_parrainage)
  values(new.id,v_code) on conflict(user_id) do nothing;

  select upper(nullif(btrim(u.raw_user_meta_data->>'code_parrainage'),'')) into v_parrain_code
  from auth.users u where u.id=new.id;

  if v_parrain_code is not null then
    select c.user_id into v_parrain_id
    from public.rocy_dokun_comptes c
    where upper(c.code_parrainage)=v_parrain_code;
    if v_parrain_id is not null and v_parrain_id <> new.id then
      insert into public.rocy_dokun_parrainages(parrain_id,filleul_id,code_utilise)
      values(v_parrain_id,new.id,v_parrain_code)
      on conflict(filleul_id) do nothing;
    end if;
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.rocy_dokun_est_compte_verifie(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select exists (
    select 1 from public.profils p
    where p.id = p_user_id
      and coalesce(p.tel_verifie,false)
      and coalesce(p.kyc_verifie,false)
      and p.kyc_statut = 'verifie'
      and (
        coalesce(p.type_vendeur,'particulier') <> 'entreprise'
        or (
          coalesce(p.email_verifie,false)
          and p.entreprise_statut_kyc = 'verifie'
        )
      )
  );
$function$


CREATE OR REPLACE FUNCTION public.rocy_dokun_evaluer_activite()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare v_uid uuid:=auth.uid(); v_created timestamptz;
begin
 if v_uid is null then raise exception 'Connexion obligatoire.'; end if;
 select created_at into v_created from public.profils where id=v_uid;
 if v_created is null or v_created>now()-interval '30 days' then
   return jsonb_build_object('eligible',false,'raison','delai_30_jours');
 end if;
 -- Une vraie action doit avoir lieu après le 30e jour, pas seulement le jour de l'inscription.
 if not (
   exists(select 1 from public.produits p
     where coalesce(p.vendeur_id,p.user_id)=v_uid and p.statut='en_ligne'
       and p.valide_le is not null and p.valide_le>=v_created+interval '30 days')
   or exists(select 1 from public.rocy_confirmations_reception r
     join public.commandes c on c.id=r.commande_id
     where (c.acheteur_id=v_uid or c.vendeur_id=v_uid)
       and r.created_at>=v_created+interval '30 days')
 ) then
   return jsonb_build_object('eligible',false,'raison','aucune_activite_apres_30_jours');
 end if;
 perform public.rocy_dokun_attribuer_evenement(v_uid,'activite_30_jours','profil',v_uid::text);
 return jsonb_build_object('eligible',true,'attribue',true);
end;
$function$


CREATE OR REPLACE FUNCTION public.rocy_dokun_lier_parrainage(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare v_uid uuid:=auth.uid(); v_parrain uuid; v_code text:=upper(btrim(coalesce(p_code,''))); v_created timestamptz;
begin
 if v_uid is null then raise exception 'Connexion obligatoire.'; end if;
 select created_at into v_created from public.profils where id=v_uid;
 if v_created is null or v_created<now()-interval '24 hours' then
   raise exception 'Le code de parrainage doit être ajouté dans les 24 heures suivant la création du compte.';
 end if;
 if v_code='' or length(v_code)>20 then raise exception 'Code de parrainage invalide.'; end if;
 select user_id into v_parrain from public.rocy_dokun_comptes where upper(code_parrainage)=v_code;
 if v_parrain is null then raise exception 'Code de parrainage introuvable.'; end if;
 if v_parrain=v_uid then raise exception 'Tu ne peux pas utiliser ton propre code.'; end if;
 if exists(select 1 from public.rocy_dokun_parrainages where filleul_id=v_uid) then
   raise exception 'Un parrain est déjà associé à ce compte.';
 end if;
 if exists(select 1 from public.rocy_dokun_mouvements where user_id=v_uid) then
   raise exception 'Le parrainage ne peut plus être modifié après le premier mouvement de points.';
 end if;
 insert into public.rocy_dokun_parrainages(parrain_id,filleul_id,code_utilise)
 values(v_parrain,v_uid,v_code);
 return jsonb_build_object('success',true);
end; $function$


CREATE OR REPLACE FUNCTION public.rocy_dokun_tableau_bord()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid(); v_result jsonb;
begin
  if v_uid is null then raise exception 'Connexion obligatoire.'; end if;
  perform public.rocy_dokun_evaluer_activite();
  select jsonb_build_object(
    'code_parrainage',c.code_parrainage,
    'points_solde',c.points_solde,
    'niveau',case when c.points_solde>=4000 then 'Diamant'
      when c.points_solde>=1500 then 'Or'
      when c.points_solde>=500 then 'Argent' else 'Bronze' end,
    'historique',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',m.id,'evenement',m.evenement,'points',m.points,'sens',m.sens,
        'details',m.details,'created_at',m.created_at,'reference_type',m.reference_type
      ) order by m.created_at desc) from (
        select * from public.rocy_dokun_mouvements where user_id=v_uid
        order by created_at desc limit 30
      ) m
    ),'[]'::jsonb),
    'parrainages',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',p.id,'filleul_id',p.filleul_id,'created_at',p.created_at,
        'points_generes',coalesce((select sum(m.points) from public.rocy_dokun_mouvements m
          where m.parrainage_id=p.id and m.user_id=v_uid and m.sens='credit'),0)
      ) order by p.created_at desc)
      from public.rocy_dokun_parrainages p where p.parrain_id=v_uid
    ),'[]'::jsonb)
  ) into v_result
  from public.rocy_dokun_comptes c where c.user_id=v_uid;
  return coalesce(v_result,jsonb_build_object('points_solde',0,'historique','[]'::jsonb,'parrainages','[]'::jsonb));
end;
$function$

CREATE TRIGGER trg_rocy_dokun_validation_annonce AFTER UPDATE OF statut ON public.produits FOR EACH ROW WHEN ((old.statut IS DISTINCT FROM new.statut)) EXECUTE FUNCTION rocy_dokun_apres_validation_annonce();
CREATE TRIGGER trg_rocy_dokun_creer_compte AFTER INSERT ON public.profils FOR EACH ROW EXECUTE FUNCTION rocy_dokun_creer_compte();
CREATE TRIGGER trg_rocy_dokun_verification AFTER UPDATE OF tel_verifie, kyc_verifie, kyc_statut, email_verifie, entreprise_statut_kyc ON public.profils FOR EACH ROW WHEN (((old.tel_verifie IS DISTINCT FROM new.tel_verifie) OR (old.kyc_verifie IS DISTINCT FROM new.kyc_verifie) OR (old.kyc_statut IS DISTINCT FROM new.kyc_statut) OR (old.email_verifie IS DISTINCT FROM new.email_verifie) OR (old.entreprise_statut_kyc IS DISTINCT FROM new.entreprise_statut_kyc))) EXECUTE FUNCTION rocy_dokun_apres_verification_compte();
CREATE TRIGGER trg_rocy_dokun_reception_commande AFTER INSERT ON public.rocy_confirmations_reception FOR EACH ROW EXECUTE FUNCTION rocy_dokun_apres_reception_commande();
insert into public.rocy_dokun_comptes(user_id,code_parrainage) select p.id,upper(substr(md5(p.id::text||gen_random_uuid()::text),1,8)) from public.profils p on conflict(user_id) do nothing;
revoke insert,update,delete on public.rocy_dokun_comptes,public.rocy_dokun_parrainages,public.rocy_dokun_mouvements from anon,authenticated;
grant select on public.rocy_dokun_comptes,public.rocy_dokun_parrainages,public.rocy_dokun_mouvements to authenticated;
revoke all on function public.rocy_dokun_est_compte_verifie(uuid) from public,anon,authenticated;
revoke all on function public.rocy_dokun_creer_compte() from public,anon,authenticated;
revoke all on function public.rocy_dokun_attribuer_evenement(uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.rocy_dokun_apres_verification_compte() from public,anon,authenticated;
revoke all on function public.rocy_dokun_apres_validation_annonce() from public,anon,authenticated;
revoke all on function public.rocy_dokun_apres_reception_commande() from public,anon,authenticated;
revoke all on function public.rocy_dokun_evaluer_activite() from public,anon;
revoke all on function public.rocy_dokun_tableau_bord() from public,anon;
revoke all on function public.rocy_dokun_lier_parrainage(text) from public,anon;
grant execute on function public.rocy_dokun_evaluer_activite() to authenticated;
grant execute on function public.rocy_dokun_tableau_bord() to authenticated;
grant execute on function public.rocy_dokun_lier_parrainage(text) to authenticated;
