-- Créer un code Dɔ̀kùn pour chaque compte déjà existant.
insert into public.rocy_dokun_comptes(user_id,code_parrainage)
select p.id,upper(substr(md5(p.id::text || gen_random_uuid()::text),1,8))
from public.profils p
on conflict(user_id) do nothing;

-- Le rattachement manuel d'un code n'est permis que dans les 24 h après inscription.
create or replace function public.rocy_dokun_lier_parrainage(p_code text)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare v_uid uuid:=auth.uid(); v_parrain uuid; v_code text:=upper(btrim(coalesce(p_code,''))); v_created timestamptz;
begin
 if v_uid is null then raise exception 'Connexion obligatoire.'; end if;
 select created_at into v_created from public.profils where id=v_uid;
 if v_created is null or v_created<now()-interval '24 hours' then raise exception 'Le code de parrainage doit être ajouté dans les 24 heures suivant la création du compte.'; end if;
 if v_code='' or length(v_code)>20 then raise exception 'Code de parrainage invalide.'; end if;
 select user_id into v_parrain from public.rocy_dokun_comptes where upper(code_parrainage)=v_code;
 if v_parrain is null then raise exception 'Code de parrainage introuvable.'; end if;
 if v_parrain=v_uid then raise exception 'Tu ne peux pas utiliser ton propre code.'; end if;
 if exists(select 1 from public.rocy_dokun_parrainages where filleul_id=v_uid) then raise exception 'Un parrain est déjà associé à ce compte.'; end if;
 if exists(select 1 from public.rocy_dokun_mouvements where user_id=v_uid) then raise exception 'Le parrainage ne peut plus être modifié après le premier mouvement de points.'; end if;
 insert into public.rocy_dokun_parrainages(parrain_id,filleul_id,code_utilise) values(v_parrain,v_uid,v_code);
 return jsonb_build_object('success',true);
end; $$;