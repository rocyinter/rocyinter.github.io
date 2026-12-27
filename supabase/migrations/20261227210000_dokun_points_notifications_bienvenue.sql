create or replace function public.rocy_dokun_attribuer_evenement(
  p_user_id uuid,
  p_evenement text,
  p_reference_type text default null,
  p_reference_id text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_filleul integer := 0;
  v_parrain integer := 0;
  v_parrainage uuid;
  v_parrain_id uuid;
  v_cle text;
  v_mouvement_id uuid;
  v_libelle text;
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

  v_libelle := case p_evenement
    when 'compte_verifie' then 'vérification de compte'
    when 'premiere_annonce_approuvee' then 'première annonce approuvée'
    when 'premiere_vente_terminee' then 'première vente terminée'
    when 'activite_30_jours' then 'activité réelle de 30 jours'
    when 'premiere_commande_recue' then 'première commande reçue'
    when 'deuxieme_commande_recue' then 'deuxième commande reçue'
    else 'événement Dɔ̀kùn' end;

  v_cle := p_user_id::text || ':' || p_evenement;
  insert into public.rocy_dokun_mouvements(
    user_id,evenement,points,sens,reference_type,reference_id,cle_idempotence,details
  ) values (
    p_user_id,p_evenement,v_filleul,'credit',p_reference_type,p_reference_id,
    v_cle || ':filleul',jsonb_build_object('role_recompense','filleul')
  ) on conflict(cle_idempotence) do nothing
  returning id into v_mouvement_id;

  if v_mouvement_id is not null then
    update public.rocy_dokun_comptes
       set points_solde=points_solde+v_filleul,updated_at=now()
     where user_id=p_user_id;
    perform public.rocy_notification_creer_interne(
      p_user_id,'dokun_points_gagnes','Tu as gagné des points Dɔ̀kùn',
      'Félicitations ! Tu as gagné '||v_filleul||' points pour '||v_libelle||'.',
      'dokun_points',null,
      jsonb_build_object('mouvement_id',v_mouvement_id,'points',v_filleul,'evenement',p_evenement,'cle_idempotence',v_cle||':filleul')
    );
  end if;

  select id,parrain_id into v_parrainage,v_parrain_id
  from public.rocy_dokun_parrainages where filleul_id=p_user_id;

  if v_parrain_id is not null then
    v_mouvement_id := null;
    insert into public.rocy_dokun_mouvements(
      user_id,parrainage_id,evenement,points,sens,reference_type,reference_id,cle_idempotence,details
    ) values (
      v_parrain_id,v_parrainage,p_evenement,v_parrain,'credit',p_reference_type,p_reference_id,
      v_cle || ':parrain',jsonb_build_object('role_recompense','parrain','filleul_id',p_user_id)
    ) on conflict(cle_idempotence) do nothing
    returning id into v_mouvement_id;

    if v_mouvement_id is not null then
      update public.rocy_dokun_comptes
         set points_solde=points_solde+v_parrain,updated_at=now()
       where user_id=v_parrain_id;
      perform public.rocy_notification_creer_interne(
        v_parrain_id,'dokun_points_gagnes','Tu as gagné des points Dɔ̀kùn',
        'Bonne nouvelle ! Ton filleul a réalisé une action qui te rapporte '||v_parrain||' points : '||v_libelle||'.',
        'dokun_points',null,
        jsonb_build_object('mouvement_id',v_mouvement_id,'points',v_parrain,'evenement',p_evenement,'filleul_id',p_user_id,'cle_idempotence',v_cle||':parrain')
      );
    end if;
  end if;
end;
$$;

create or replace function public.rocy_dokun_bienvenue()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  perform public.rocy_notification_creer_interne(
    new.id,
    'bienvenue_compte',
    'Bienvenue sur ROCYINTER !',
    'Ton compte ROCYINTER a bien été créé. Découvre la marketplace, complète ton profil et profite de ton espace pour acheter et vendre.',
    'compte',
    new.id,
    jsonb_build_object('evenement','creation_compte','source','inscription')
  );
  return new;
end;
$$;

revoke all on function public.rocy_dokun_bienvenue() from public, anon, authenticated;
drop trigger if exists trg_rocy_dokun_bienvenue on public.profils;
create trigger trg_rocy_dokun_bienvenue
after insert on public.profils
for each row execute function public.rocy_dokun_bienvenue();