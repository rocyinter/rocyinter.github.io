-- Gestion des collaborateurs : le gestionnaire financier conserve ses droits financiers et commandes/livraisons, sans gérer les collaborateurs.
-- L'administrateur principal conserve seul le pouvoir d'attribuer le rôle admin_secondaire.

create or replace function public.rocy_configuration_permissions_collaborateur()
returns jsonb language sql stable security definer
set search_path to 'public','pg_temp'
as $function$
select jsonb_build_object(
 'permissions_autorisees',jsonb_build_array(
  'produits.lire','produits.valider','produits.refuser','produits.signaler','avis.lire',
  'commandes.lire','commandes.modifier','livraisons.lire','livraisons.modifier',
  'paiements.lire','commissions.lire','fonds.lire','retraits.lire','retraits.modifier',
  'retraits.refuser','retraits.declarer_paiement_manuel','retraits.preuves.lire',
  'remboursements.traiter','journal_financier.lire','messages.lire','messages.repondre',
  'reclamations.lire','reclamations.traiter','litiges.lire','litiges.traiter','litiges.instruire',
  'avantages.lire','avantages.attribuer','paiements.verifier','kyc.gerer','telephones.verifier',
  'gestion_publicites','dokun.recompenses','collaborateurs.gerer'
 ),
 'permissions_par_role',jsonb_build_object(
  'gestionnaire_annonces',jsonb_build_object('produits.lire',true,'produits.valider',true,'produits.refuser',true,'produits.signaler',true,'dokun.recompenses',true),
  'gestionnaire_commandes',jsonb_build_object('commandes.lire',true,'commandes.modifier',true,'livraisons.lire',true,'livraisons.modifier',true),
  'gestionnaire_financier',jsonb_build_object(
   'commandes.lire',true,'commandes.modifier',true,'livraisons.lire',true,'livraisons.modifier',true,
   'paiements.lire',true,'commissions.lire',true,'fonds.lire',true,'retraits.lire',true,
   'retraits.modifier',true,'retraits.refuser',true,'retraits.declarer_paiement_manuel',true,
   'retraits.preuves.lire',true,'journal_financier.lire',true,'remboursements.traiter',true,
   'litiges.lire',true,'litiges.traiter',true,'avantages.lire',true,'avantages.attribuer',true,
   'paiements.verifier',true,'kyc.gerer',true,'telephones.verifier',true,
   'avis.lire',true,'dokun.recompenses',true
  ),
  'service_client',jsonb_build_object('messages.lire',true,'messages.repondre',true,'reclamations.lire',true,'reclamations.traiter',true,'litiges.lire',true,'litiges.instruire',true,'avantages.lire',true,'kyc.gerer',true,'telephones.verifier',true,'avis.lire',true,'dokun.recompenses',true),
  'gestionnaire_dokun',jsonb_build_object('dokun.recompenses',true)
 )
);
$function$;

create or replace function public.rocy_liste_collaborateurs()
returns table(user_id uuid,nom_complet text,email text,role text,permissions jsonb,actif boolean,created_at timestamptz)
language plpgsql stable security definer set search_path to 'public','pg_temp'
as $function$
begin
 if auth.uid() is distinct from '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid and not public.rocy_a_permission('collaborateurs.gerer') then
  raise exception 'Accès refusé : permission de gestion des collaborateurs requise.';
 end if;
 return query select c.user_id,p.nom_complet::text,p.email::text,c.role,c.permissions,c.actif,c.created_at
 from public.rocy_collaborateurs c left join public.profils p on p.id=c.user_id order by c.created_at desc;
end;
$function$;

create or replace function public.rocy_rechercher_comptes_collaborateurs(p_recherche text)
returns table(user_id uuid,nom_complet text,email text,role_actuel text)
language plpgsql stable security definer set search_path to 'public','pg_temp'
as $function$
begin
 if auth.uid() is distinct from '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid and not public.rocy_a_permission('collaborateurs.gerer') then
  raise exception 'Accès refusé : permission de gestion des collaborateurs requise.';
 end if;
 if length(trim(coalesce(p_recherche,'')))<3 then raise exception 'Saisissez au moins trois caractères.'; end if;
 return query select p.id,p.nom_complet::text,p.email::text,p.role::text
 from public.profils p where p.id<>auth.uid()
 and (p.email ilike '%'||trim(p_recherche)||'%' or p.nom_complet ilike '%'||trim(p_recherche)||'%')
 and not exists(select 1 from public.rocy_collaborateurs c where c.user_id=p.id)
 order by p.nom_complet limit 20;
end;
$function$;

create or replace function public.rocy_gerer_collaborateur(p_user_id uuid,p_role text,p_permissions jsonb default '{}'::jsonb,p_actif boolean default true)
returns void language plpgsql security definer set search_path to 'public','pg_temp'
as $function$
declare
 v_config jsonb; v_permissions_autorisees jsonb; v_permissions_par_role jsonb; v_permissions jsonb:='{}'::jsonb;
 v_ancien_role text; v_anciennes_permissions jsonb; v_ancien_actif boolean; v_existe boolean:=false;
 v_nouvel_actif boolean; v_action text; v_principal boolean:=auth.uid()='70220846-67a5-4f26-ac18-59adf380d9a0'::uuid;
begin
 if not v_principal and not public.rocy_a_permission('collaborateurs.gerer') then raise exception 'Accès refusé : permission de gestion des collaborateurs requise.'; end if;
 if p_user_id is null then raise exception 'Identifiant utilisateur obligatoire.'; end if;
 if p_user_id=auth.uid() then raise exception 'Impossible de modifier son propre compte collaborateur.'; end if;
 if p_role is null or p_role not in ('admin_secondaire','gestionnaire_annonces','gestionnaire_commandes','gestionnaire_financier','service_client') then raise exception 'Rôle collaborateur non autorisé.'; end if;
 if not v_principal and p_role='admin_secondaire' then raise exception 'Seul l’administrateur principal peut attribuer le rôle administrateur secondaire.'; end if;
 select c.role,c.permissions,c.actif into v_ancien_role,v_anciennes_permissions,v_ancien_actif from public.rocy_collaborateurs c where c.user_id=p_user_id for update;
 v_existe:=found;
 if not v_principal and v_ancien_role='admin_secondaire' then raise exception 'Le gestionnaire financier ne peut pas modifier un administrateur secondaire.'; end if;
 if not exists(select 1 from public.profils where id=p_user_id) then raise exception 'Ce compte utilisateur n’existe pas.'; end if;
 v_config:=public.rocy_configuration_permissions_collaborateur();
 v_permissions_autorisees:=v_config->'permissions_autorisees'; v_permissions_par_role:=v_config->'permissions_par_role';
 if p_role='admin_secondaire' then
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception 'Les permissions doivent être un objet JSON.'; end if;
  if exists(select 1 from jsonb_each(p_permissions) e(cle,valeur) where not (v_permissions_autorisees ? e.cle) or jsonb_typeof(e.valeur)<>'boolean') then raise exception 'Une permission est inconnue ou sa valeur est invalide.'; end if;
  v_permissions:=p_permissions;
 else
  v_permissions:=coalesce(v_permissions_par_role->p_role,'{}'::jsonb);
  if jsonb_typeof(v_permissions)<>'object' or v_permissions='{}'::jsonb then raise exception 'Configuration de permissions absente pour le rôle.'; end if;
 end if;
 v_nouvel_actif:=coalesce(p_actif,true);
 insert into public.rocy_collaborateurs(user_id,role,permissions,actif,created_by,updated_at)
 values(p_user_id,p_role,v_permissions,v_nouvel_actif,auth.uid(),now())
 on conflict(user_id) do update set role=excluded.role,permissions=excluded.permissions,actif=excluded.actif,updated_at=now();
 if not v_existe then v_action:='collaborateur_cree'; elsif not v_nouvel_actif then v_action:='collaborateur_desactive'; else v_action:='collaborateur_modifie'; end if;
 insert into public.rocy_historique_administratif(acteur_id,collaborateur_id,action,resultat,details,source)
 values(auth.uid(),p_user_id,v_action,'operation_collaborateur_enregistree',
 jsonb_build_object('collaborateur_id',p_user_id,'ancien_role',v_ancien_role,'nouveau_role',p_role,
 'anciennes_permissions',coalesce(v_anciennes_permissions,'{}'::jsonb),'nouvelles_permissions',v_permissions,
 'ancien_actif',v_ancien_actif,'nouvel_actif',v_nouvel_actif,'collaborateur_existant',v_existe),'rpc');
end;
$function$;

-- Applique les droits commandes/livraisons aux comptes financiers existants et retire
-- tout droit de gestion des collaborateurs.
update public.rocy_collaborateurs
set permissions=coalesce(permissions,'{}'::jsonb)||jsonb_build_object(
  'commandes.lire',true,'commandes.modifier',true,
  'livraisons.lire',true,'livraisons.modifier',true
),
updated_at=now()
where role='gestionnaire_financier' and actif=true;
