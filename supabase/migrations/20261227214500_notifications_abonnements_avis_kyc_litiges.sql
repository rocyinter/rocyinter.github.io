create or replace function public.rocy_notifier_changement_verification_profil()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_message text;
begin
  if old.tel_verifie is distinct from new.tel_verifie
     or old.email_verifie is distinct from new.email_verifie
     or old.kyc_verifie is distinct from new.kyc_verifie
     or old.kyc_statut is distinct from new.kyc_statut
     or old.entreprise_statut_kyc is distinct from new.entreprise_statut_kyc then
    v_message := 'Le statut de vérification de votre compte a été mis à jour. Consultez votre profil pour voir les éléments validés ou ceux qui nécessitent une action.';
    if new.kyc_statut in ('refuse','refusee','rejete','rejetee') or new.entreprise_statut_kyc in ('refuse','refusee','rejete','rejetee') then
      v_message := 'Un élément de votre dossier de vérification n’a pas été accepté. Consultez votre profil pour connaître les corrections nécessaires.';
    elsif coalesce(new.kyc_verifie,false) or coalesce(new.tel_verifie,false) or coalesce(new.email_verifie,false) then
      v_message := 'Une étape de vérification de votre compte vient d’être validée. Consultez votre profil pour vérifier l’état de votre dossier.';
    end if;
    perform public.rocy_notification_creer_interne(new.id,'verification_compte_mise_a_jour','Mise à jour de votre vérification',
      v_message,'profil',null,jsonb_build_object('profil_id',new.id,'tel_verifie',new.tel_verifie,'email_verifie',new.email_verifie,
      'kyc_verifie',new.kyc_verifie,'kyc_statut',new.kyc_statut,'entreprise_statut_kyc',new.entreprise_statut_kyc,'maj_at',now()));
  end if;
  return new;
end;
$$;

create or replace function public.rocy_notifier_evenement_litige()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_nom text; v_type_acheteur text; v_type_vendeur text;
begin
  if tg_op='INSERT' then
    select coalesce(nom_produit,'article') into v_nom from public.commandes where id=new.commande_id;
    if new.acheteur_id is not null then
      perform public.rocy_notification_creer_interne(new.acheteur_id,'litige_ouvert_acheteur','Votre litige a été ouvert',
        'Votre dossier concernant « '||left(coalesce(v_nom,'article'),140)||' » a été transmis à ROCYINTER. Les fonds concernés restent soumis à la procédure de litige.',
        'litige',new.id,jsonb_build_object('litige_id',new.id,'commande_id',new.commande_id,'statut',new.statut));
    end if;
    if new.vendeur_id is not null then
      perform public.rocy_notification_creer_interne(new.vendeur_id,'litige_ouvert_vendeur','Un litige concerne une commande',
        'Un litige a été ouvert concernant « '||left(coalesce(v_nom,'votre article'),140)||' ». Consultez votre espace de commandes pour suivre le dossier.',
        'litige',new.id,jsonb_build_object('litige_id',new.id,'commande_id',new.commande_id,'statut',new.statut));
    end if;
    return new;
  end if;
  if old.statut is distinct from new.statut and new.statut in ('en_examen','resolu','ferme') then
    v_type_acheteur := 'litige_statut_'||new.statut||'_acheteur';
    v_type_vendeur := 'litige_statut_'||new.statut||'_vendeur';
    if new.acheteur_id is not null then
      perform public.rocy_notification_creer_interne(new.acheteur_id,v_type_acheteur,'Mise à jour de votre litige',
        'Le statut de votre litige est maintenant : '||new.statut||'. Consultez le dossier pour prendre connaissance des informations disponibles.',
        'litige',new.id,jsonb_build_object('litige_id',new.id,'commande_id',new.commande_id,'statut',new.statut,'decision',new.decision));
    end if;
    if new.vendeur_id is not null then
      perform public.rocy_notification_creer_interne(new.vendeur_id,v_type_vendeur,'Mise à jour du litige',
        'Le statut du litige concernant votre commande est maintenant : '||new.statut||'. Consultez votre espace de commandes.',
        'litige',new.id,jsonb_build_object('litige_id',new.id,'commande_id',new.commande_id,'statut',new.statut,'decision',new.decision));
    end if;
  end if;
  return new;
end;
$$;