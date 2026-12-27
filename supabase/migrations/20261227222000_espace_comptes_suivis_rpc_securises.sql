create or replace function public.rocy_mes_comptes_suivis()
returns table(vendeur_id uuid, nom_affiche text, photo_profil text, suivi_depuis timestamptz)
language sql stable security definer set search_path = pg_catalog, public, pg_temp
as $$
 select a.vendeur_id, coalesce(nullif(p.nom_entreprise,''),nullif(p.nom_complet,''),nullif(p.nom,''),'Boutique ROCYINTER'), p.photo_profil, a.created_at
 from public.rocy_abonnements_vendeurs a left join public.profils p on p.id=a.vendeur_id
 where a.acheteur_id=auth.uid() order by a.created_at desc;
$$;
revoke all on function public.rocy_mes_comptes_suivis() from public, anon;
grant execute on function public.rocy_mes_comptes_suivis() to authenticated;

create or replace function public.rocy_se_desabonner_vendeur(p_vendeur_id uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare v_count integer;
begin
 if auth.uid() is null or p_vendeur_id is null or p_vendeur_id=auth.uid() then raise exception 'Demande non autorisée'; end if;
 delete from public.rocy_abonnements_vendeurs where acheteur_id=auth.uid() and vendeur_id=p_vendeur_id;
 get diagnostics v_count = row_count;
 return v_count>0;
end;
$$;
revoke all on function public.rocy_se_desabonner_vendeur(uuid) from public, anon;
grant execute on function public.rocy_se_desabonner_vendeur(uuid) to authenticated;
