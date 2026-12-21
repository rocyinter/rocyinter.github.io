CREATE OR REPLACE FUNCTION public.rocy_sync_identite_commerciale_profil()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if new.role='vendeur' then
    update public.produits
    set nom_entreprise=case when new.type_vendeur='entreprise' then new.nom_entreprise else null end,
        type_vendeur=coalesce(new.type_vendeur,'particulier')
    where coalesce(vendeur_id,user_id)=new.id;
  end if;
  return new;
end;
$function$;

DROP TRIGGER IF EXISTS rocy_sync_identite_commerciale_profil ON public.profils;
CREATE TRIGGER rocy_sync_identite_commerciale_profil
AFTER UPDATE OF nom_entreprise,type_vendeur,role ON public.profils
FOR EACH ROW EXECUTE FUNCTION public.rocy_sync_identite_commerciale_profil();

CREATE OR REPLACE FUNCTION public.rocy_admin_debannir_utilisateur(p_user_id uuid, p_motif text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare v_email text;
begin
  if auth.uid() is distinct from '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid then
    raise exception 'Accès interdit';
  end if;
  if p_user_id is null or p_user_id=auth.uid() then raise exception 'Utilisateur non autorisé'; end if;
  select email into v_email from public.profils where id=p_user_id for update;
  if not found then raise exception 'Profil introuvable'; end if;
  update public.profils set compte_bloque=false where id=p_user_id;
  insert into public.logs(user_id,action,details,email,page,created_at,date)
  values(p_user_id,'debanissement',coalesce(nullif(btrim(p_motif),''),'Débannissement par administration'),v_email,'admin',now(),now());
end;
$function$;

REVOKE ALL ON FUNCTION public.rocy_admin_debannir_utilisateur(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_debannir_utilisateur(uuid,text) TO authenticated, service_role;
