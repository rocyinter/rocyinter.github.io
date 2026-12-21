CREATE OR REPLACE FUNCTION public.rocy_securiser_creation_profil()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
declare v_uid uuid; v_email text;
begin
  if tg_op='INSERT' then
    v_uid:=auth.uid();
    if v_uid is null then
      if pg_trigger_depth()<2 or not exists(select 1 from auth.users u where u.id=new.id) then
        raise exception 'Création de profil non autorisée.';
      end if;
      v_uid:=new.id;
    end if;
    if new.id is distinct from v_uid then raise exception 'Création de profil non autorisée.'; end if;
    new.role:=coalesce(new.role,'acheteur');
    if new.role not in ('acheteur','vendeur') then raise exception 'Le rôle initial doit être acheteur ou vendeur.'; end if;
    new.type_vendeur:=coalesce(new.type_vendeur,'particulier');
    if new.type_vendeur not in ('particulier','entreprise') or (new.role='acheteur' and new.type_vendeur<>'particulier') then
      raise exception 'Type de vendeur invalide.';
    end if;
    select u.email into v_email from auth.users u where u.id=v_uid;
    if v_email is not null then new.email:=v_email; end if;
    new.email_technique:=coalesce(new.email,'') ilike '%@rocyinter.bj';
    new.solde:=0; new.statut:='gratuit'; new.type_compte:='gratuit'; new.abonnement:='gratuit';
    new.statut_vendeur:='gratuit'; new.statut_pro:='gratuit';
    new.fin_pro:=null; new.pro_fin:=null; new.date_fin_pro:=null;
    new.demande_pro:=false; new.is_pro:=false;
    new.kyc_statut:='non_verifie'; new.kyc_verifie:=false; new.kyc_date:=null;
    new.kyc_type:=null; new.kyc_numero:=null; new.piece_identite_url:=null;
    new.tel_verifie:=false; new.email_verifie:=false; new.compte_bloque:=false;
    new.code_verif_email:=null; new.code_verif_tel:=null;
    new.code_verif_email_exp:=null; new.code_verif_tel_exp:=null;
  elsif tg_op='UPDATE' then
    if auth.uid() is not null and auth.uid()=old.id then
      new.id:=old.id;
      new.role:=old.role;
      new.type_vendeur:=old.type_vendeur;
      new.entreprise_statut_kyc:=old.entreprise_statut_kyc;
      new.compte_bloque:=old.compte_bloque;
    end if;
    new.email_technique:=coalesce(new.email,'') ilike '%@rocyinter.bj';
  end if;
  return new;
end;
$function$;

DROP TRIGGER IF EXISTS trigger_rocy_securiser_creation_profil ON public.profils;
CREATE TRIGGER trigger_rocy_securiser_creation_profil
BEFORE INSERT OR UPDATE ON public.profils
FOR EACH ROW EXECUTE FUNCTION public.rocy_securiser_creation_profil();
REVOKE ALL ON FUNCTION public.rocy_securiser_creation_profil() FROM PUBLIC, anon, authenticated;
