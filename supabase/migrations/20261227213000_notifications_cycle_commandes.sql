create or replace function public.rocy_notifier_evenements_commande()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.acheteur_id is not null then
      perform public.rocy_notification_creer_interne(new.acheteur_id,'commande_creee_acheteur','Commande créée',
        'Votre commande « '||left(coalesce(new.nom_produit,'article'),160)||' » a été créée. Le paiement reste à effectuer pour confirmer l’achat.',
        'commande',new.id,jsonb_build_object('commande_id',new.id,'statut',new.statut));
    end if;
    if new.vendeur_id is not null then
      perform public.rocy_notification_creer_interne(new.vendeur_id,'nouvelle_commande_vendeur','Nouvelle commande reçue',
        'Une commande pour « '||left(coalesce(new.nom_produit,'votre article'),160)||' » vient d’être créée. Elle sera confirmée après paiement.',
        'commande',new.id,jsonb_build_object('commande_id',new.id,'statut',new.statut));
    end if;
    return new;
  end if;
  if new.statut='paiement_confirme' and old.statut is distinct from new.statut then
    if new.acheteur_id is not null then
      perform public.rocy_notification_creer_interne(new.acheteur_id,'paiement_commande_confirme','Paiement confirmé',
        'Le paiement de votre commande « '||left(coalesce(new.nom_produit,'article'),160)||' » a été confirmé.',
        'commande',new.id,jsonb_build_object('commande_id',new.id,'statut',new.statut));
    end if;
    if new.vendeur_id is not null then
      perform public.rocy_notification_creer_interne(new.vendeur_id,'paiement_commande_confirme_vendeur','Paiement confirmé pour une vente',
        'Le paiement de la commande « '||left(coalesce(new.nom_produit,'votre article'),160)||' » est confirmé. Vous pouvez préparer l’expédition selon les consignes de ROCYINTER.',
        'commande',new.id,jsonb_build_object('commande_id',new.id,'statut',new.statut));
    end if;
  end if;
  if new.date_envoi is not null and old.date_envoi is null and new.acheteur_id is not null then
    perform public.rocy_notification_creer_interne(new.acheteur_id,'commande_expediee','Votre commande a été expédiée',
      'La commande « '||left(coalesce(new.nom_produit,'article'),160)||' » a été déclarée expédiée.'||
      case when nullif(btrim(coalesce(new.transporteur_autre,new.transporteur)), '') is not null then ' Transporteur : '||left(coalesce(new.transporteur_autre,new.transporteur),120)||'.' else '' end||
      case when nullif(btrim(new.numero_colis),'') is not null then ' Numéro de suivi : '||left(new.numero_colis,120)||'.' else '' end,
      'commande',new.id,jsonb_build_object('commande_id',new.id,'date_envoi',new.date_envoi,'transporteur',coalesce(new.transporteur_autre,new.transporteur),'numero_colis',new.numero_colis));
  end if;
  return new;
end;
$$;
revoke all on function public.rocy_notifier_evenements_commande() from public,anon,authenticated;
drop trigger if exists trg_rocy_notifier_evenements_commande on public.commandes;
create trigger trg_rocy_notifier_evenements_commande after insert or update of statut,date_envoi on public.commandes
for each row execute function public.rocy_notifier_evenements_commande();

create or replace function public.rocy_notifier_reception_commande()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_commande public.commandes%rowtype;
begin
  select * into v_commande from public.commandes where id=new.commande_id;
  if not found then return new; end if;
  if new.acheteur_id is not null then
    perform public.rocy_notification_creer_interne(new.acheteur_id,'reception_commande_confirmee_acheteur','Réception confirmée',
      'Votre réception de la commande « '||left(coalesce(v_commande.nom_produit,'article'),160)||' » est bien enregistrée.',
      'commande',new.commande_id,jsonb_build_object('commande_id',new.commande_id,'confirmation',new.confirmation));
  end if;
  if v_commande.vendeur_id is not null then
    perform public.rocy_notification_creer_interne(v_commande.vendeur_id,'reception_commande_confirmee_vendeur','Commande reçue par l’acheteur',
      'L’acheteur a confirmé la réception de votre commande « '||left(coalesce(v_commande.nom_produit,'article'),160)||' ». La suite du traitement du solde suit les règles de ROCYINTER.',
      'commande',new.commande_id,jsonb_build_object('commande_id',new.commande_id,'confirmation',new.confirmation));
  end if;
  return new;
end;
$$;
revoke all on function public.rocy_notifier_reception_commande() from public,anon,authenticated;
drop trigger if exists trg_rocy_notifier_reception_commande on public.rocy_confirmations_reception;
create trigger trg_rocy_notifier_reception_commande after insert on public.rocy_confirmations_reception
for each row execute function public.rocy_notifier_reception_commande();