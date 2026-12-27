create or replace function public.rocy_dokun_lister_demandes_admin()
returns jsonb language plpgsql security definer
set search_path='pg_catalog','public','pg_temp'
as $$
begin
 if auth.uid() is null or not(auth.uid()='70220846-67a5-4f26-ac18-59adf380d9a0'::uuid or coalesce(public.rocy_a_permission('dokun.recompenses'),false)) then
  raise exception 'Accès administratif non autorisé.';
 end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',d.id,'user_id',d.user_id,
   'nom_membre',coalesce(nullif(p.nom_complet,''),nullif(p.nom,''),nullif(p.nom_entreprise,''),'Membre ROCYINTER'),
   'type_vendeur',p.type_vendeur,
   'email',case when coalesce(p.email_technique,false) then null else p.email end,
   'nom',r.nom,'cout_points',d.points_reserves,'statut',d.statut,
   'demande_at',d.demande_at,'motif',d.motif,'details',d.details,
   'type_recompense',r.type_recompense,'duree_heures',r.duree_heures,
   'nombre_boosts',r.nombre_boosts,'duree_boost_heures',r.duree_boost_heures
  ) order by d.demande_at)
  from public.rocy_dokun_demandes d
  join public.rocy_dokun_recompenses r on r.id=d.recompense_id
  left join public.profils p on p.id=d.user_id
  where d.statut='en_attente'
 ),'[]'::jsonb);
end; $$;
revoke all on function public.rocy_dokun_lister_demandes_admin() from public,anon;
grant execute on function public.rocy_dokun_lister_demandes_admin() to authenticated;