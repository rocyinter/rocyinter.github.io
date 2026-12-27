create or replace function public.rocy_dokun_notifier_demande()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_nom text;
begin
  select nom into v_nom from public.rocy_dokun_recompenses where id = new.recompense_id;
  if tg_op = 'INSERT' then
    insert into public.notifications_utilisateurs
      (destinataire_id, type, titre, message, reference_type, reference_id, donnees)
    values
      (new.user_id, 'dokun_demande_recompense', 'Demande de récompense reçue',
       'Votre demande « ' || coalesce(v_nom, 'Récompense Dɔ̀kùn') || ' » a bien été transmise à l’équipe ROCYINTER. Vous recevrez une notification après son examen.',
       'dokun_recompense', new.id,
       jsonb_build_object('demande_id', new.id, 'recompense_id', new.recompense_id, 'statut', new.statut));
  elsif tg_op = 'UPDATE' and old.statut is distinct from new.statut and new.statut in ('approuvee','refusee') then
    insert into public.notifications_utilisateurs
      (destinataire_id, type, titre, message, reference_type, reference_id, donnees)
    values
      (new.user_id,
       case when new.statut = 'approuvee' then 'dokun_recompense_approuvee' else 'dokun_recompense_refusee' end,
       case when new.statut = 'approuvee' then 'Récompense Dɔ̀kùn approuvée' else 'Demande Dɔ̀kùn refusée' end,
       case when new.statut = 'approuvee'
         then 'Bonne nouvelle ! Votre demande « ' || coalesce(v_nom, 'Récompense Dɔ̀kùn') || ' » a été approuvée. Les avantages prévus ont été activés.'
         else 'Votre demande « ' || coalesce(v_nom, 'Récompense Dɔ̀kùn') || ' » n’a pas été approuvée. Les points réservés ont été libérés.' ||
           case when nullif(btrim(new.motif), '') is not null then ' Motif : ' || left(new.motif, 500) else '' end
       end,
       'dokun_recompense', new.id,
       jsonb_build_object('demande_id', new.id, 'recompense_id', new.recompense_id, 'statut', new.statut, 'motif', new.motif));
  end if;
  return new;
end;
$$;
revoke all on function public.rocy_dokun_notifier_demande() from public, anon, authenticated;
drop trigger if exists trg_rocy_dokun_notifier_demande on public.rocy_dokun_demandes;
create trigger trg_rocy_dokun_notifier_demande
after insert or update of statut on public.rocy_dokun_demandes
for each row execute function public.rocy_dokun_notifier_demande();