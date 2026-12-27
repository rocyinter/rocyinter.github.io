-- Dɔ̀kùn : permission dédiée et activation réelle des avantages après approbation.
create or replace function public.rocy_configuration_permissions_collaborateur()
returns jsonb language sql stable security definer
set search_path='public','pg_temp'
as $$
select jsonb_build_object(
 'permissions_autorisees',jsonb_build_array(
 'produits.lire','produits.valider','produits.refuser','produits.signaler','avis.lire',
 'commandes.lire','commandes.modifier','livraisons.lire','livraisons.modifier',
 'paiements.lire','commissions.lire','fonds.lire','retraits.lire','retraits.modifier',
 'retraits.refuser','retraits.declarer_paiement_manuel','retraits.preuves.lire',
 'remboursements.traiter','journal_financier.lire','messages.lire','messages.repondre',
 'reclamations.lire','reclamations.traiter','litiges.lire','litiges.traiter','litiges.instruire',
 'avantages.lire','avantages.attribuer','paiements.verifier','kyc.gerer','telephones.verifier',
 'gestion_publicites','dokun.recompenses'),
 'permissions_par_role',jsonb_build_object(
 'gestionnaire_annonces',jsonb_build_object('produits.lire',true,'produits.valider',true,'produits.refuser',true,'produits.signaler',true),
 'gestionnaire_commandes',jsonb_build_object('commandes.lire',true,'commandes.modifier',true,'livraisons.lire',true,'livraisons.modifier',true),
 'gestionnaire_financier',jsonb_build_object('paiements.lire',true,'commissions.lire',true,'fonds.lire',true,'retraits.lire',true,'retraits.modifier',true,'retraits.refuser',true,'retraits.declarer_paiement_manuel',true,'retraits.preuves.lire',true,'journal_financier.lire',true,'remboursements.traiter',true,'litiges.lire',true,'litiges.traiter',true,'avantages.lire',true,'avantages.attribuer',true,'paiements.verifier',true,'kyc.gerer',true,'telephones.verifier',true),
 'service_client',jsonb_build_object('messages.lire',true,'messages.repondre',true,'reclamations.lire',true,'reclamations.traiter',true,'litiges.lire',true,'litiges.instruire',true,'avantages.lire',true,'kyc.gerer',true,'telephones.verifier',true),
 'gestionnaire_dokun',jsonb_build_object('dokun.recompenses',true)));
$$;

create or replace function public.rocy_dokun_decider_demande(p_demande_id uuid,p_decision text,p_motif text default null)
returns jsonb language plpgsql security definer
set search_path='pg_catalog','public','pg_temp'
as $$
declare
 d public.rocy_dokun_demandes%rowtype; r public.rocy_dokun_recompenses%rowtype;
 admin_id uuid:=auth.uid(); solde integer; produit bigint; debut timestamptz; fin timestamptz;
 attribution uuid; i integer; heures integer; statut_boost text;
begin
 if admin_id is null or not(admin_id='70220846-67a5-4f26-ac18-59adf380d9a0'::uuid or coalesce(public.rocy_a_permission('dokun.recompenses'),false)) then raise exception 'Accès administratif non autorisé.'; end if;
 if p_decision not in ('approuver','refuser') then raise exception 'Décision invalide.'; end if;
 select * into d from public.rocy_dokun_demandes where id=p_demande_id for update;
 if not found or d.statut<>'en_attente' then raise exception 'Demande déjà traitée ou introuvable.'; end if;
 select * into r from public.rocy_dokun_recompenses where id=d.recompense_id and actif;
 if not found then raise exception 'Récompense indisponible.'; end if;
 if p_decision='refuser' then
  update public.rocy_dokun_demandes set statut='refusee',decidee_at=now(),decidee_par=admin_id,motif=left(coalesce(nullif(btrim(p_motif),''),'Demande refusée'),500) where id=d.id;
  return jsonb_build_object('success',true,'statut','refusee','points_debites',0);
 end if;
 select points_solde into solde from public.rocy_dokun_comptes where user_id=d.user_id for update;
 if solde is null or solde<d.points_reserves then raise exception 'Solde insuffisant.'; end if;
 if r.type_recompense in ('boost','pack') then
  produit:=nullif(d.details->>'produit_id','')::bigint;
  perform 1 from public.produits where id=produit and coalesce(vendeur_id,user_id)=d.user_id and statut='en_ligne' for update;
  if not found then raise exception 'Annonce inactive ou non détenue par le bénéficiaire.'; end if;
 end if;
 update public.rocy_dokun_comptes set points_solde=points_solde-d.points_reserves,updated_at=now() where user_id=d.user_id;
 insert into public.rocy_dokun_mouvements(user_id,evenement,points,sens,reference_type,reference_id,cle_idempotence,details)
 values(d.user_id,'recompense_utilisee',d.points_reserves,'debit','demande_recompense',d.id::text,'dokun:demande:'||d.id::text,jsonb_build_object('recompense',r.id,'admin',admin_id));
 if r.type_recompense in ('pro','pack') then
  select greatest(now(),coalesce(max(x.fin),now())) into debut from (
   select fin_pro fin from public.profils where id=d.user_id union all
   select pro_fin from public.profils where id=d.user_id union all
   select date_fin_pro from public.profils where id=d.user_id union all
   select date_fin from public.rocy_avantages_commerciaux where vendeur_id=d.user_id and type_avantage='pro' and statut='actif') x;
  fin:=debut+make_interval(hours=>r.duree_heures);
  insert into public.rocy_avantages_commerciaux(vendeur_id,type_avantage,quantite,duree_jours,montant_attribue,origine,motif,statut,date_debut,date_fin,attribue_par,cle_idempotence)
  values(d.user_id,'pro',1,greatest(1,ceil(r.duree_heures/24.0)::int),0,'promotion','Dɔ̀kùn - demande '||d.id,'actif',debut,fin,admin_id,'dokun:pro:'||d.id);
  update public.profils set statut_pro='pro',abonnement='pro',is_pro=true,fin_pro=fin,pro_fin=fin,date_fin_pro=fin where id=d.user_id;
  perform public.rocy_synchroniser_statut_pro_vendeur(d.user_id);
  insert into public.rocy_dokun_avantages(demande_id,user_id,type_avantage,duree_heures,nombre,statut,debut_at,fin_at)
  values(d.id,d.user_id,'pro',r.duree_heures,1,'actif',debut,fin);
 end if;
 if r.type_recompense in ('boost','pack') then
  select greatest(now(),coalesce(max(date_fin),now())) into debut from public.boosts where produit_id=produit and statut in ('actif','programme') and date_fin>now();
  for i in 1..case when r.type_recompense='pack' then r.nombre_boosts else 1 end loop
   heures:=case when r.type_recompense='pack' then r.duree_boost_heures else r.duree_heures end;
   fin:=debut+make_interval(hours=>heures);
   insert into public.rocy_avantages_commerciaux(vendeur_id,type_avantage,produit_id,quantite,duree_jours,montant_attribue,origine,motif,statut,date_debut,date_fin,attribue_par,cle_idempotence)
   values(d.user_id,'boost',produit,1,greatest(1,ceil(heures/24.0)::int),0,'promotion','Dɔ̀kùn - demande '||d.id,'actif',debut,fin,admin_id,'dokun:boost:'||d.id||':'||i) returning id into attribution;
   statut_boost:=case when debut<=now() then 'actif' else 'programme' end;
   insert into public.boosts(annonce_id,produit_id,vendeur_id,attribution_id,type_boost,montant_boost,date_debut,date_fin,statut)
   values(null,produit,d.user_id,attribution,'dokun',0,debut,fin,statut_boost);
   insert into public.rocy_dokun_avantages(demande_id,user_id,type_avantage,duree_heures,nombre,statut,cible_produit_id,debut_at,fin_at)
   values(d.id,d.user_id,'boost',heures,1,statut_boost,produit,debut,fin);
   debut:=fin;
  end loop;
  perform public.rocy_actualiser_boosts();
 end if;
 update public.rocy_dokun_demandes set statut='approuvee',decidee_at=now(),decidee_par=admin_id,motif=left(coalesce(p_motif,''),500) where id=d.id;
 return jsonb_build_object('success',true,'statut','approuvee','points_debites',d.points_reserves,'avantages_actives',true);
end; $$;

revoke all on function public.rocy_dokun_decider_demande(uuid,text,text) from public,anon;
grant execute on function public.rocy_dokun_decider_demande(uuid,text,text) to authenticated;
