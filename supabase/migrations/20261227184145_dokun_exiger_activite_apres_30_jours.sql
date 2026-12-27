-- Le bonus 30 jours récompense une action réelle réalisée à partir du 30e jour.
create or replace function public.rocy_dokun_evaluer_activite()
returns jsonb
language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare v_uid uuid:=auth.uid(); v_created timestamptz;
begin
 if v_uid is null then raise exception 'Connexion obligatoire.'; end if;
 select created_at into v_created from public.profils where id=v_uid;
 if v_created is null or v_created>now()-interval '30 days' then
   return jsonb_build_object('eligible',false,'raison','delai_30_jours');
 end if;
 if not (
   exists(select 1 from public.produits p where coalesce(p.vendeur_id,p.user_id)=v_uid
     and p.statut='en_ligne' and p.valide_le is not null
     and p.valide_le>=v_created+interval '30 days')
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
$$;