-- Réaffirme la version masquant IFU/RCCM pour les agents sans permission KYC.
CREATE OR REPLACE FUNCTION public.rocy_admin_comptes_inscrits(p_page integer DEFAULT 1, p_page_size integer DEFAULT 50, p_search text DEFAULT NULL::text, p_role text DEFAULT NULL::text, p_email_status text DEFAULT NULL::text, p_phone_status text DEFAULT NULL::text, p_kyc_status text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
declare
  v_access jsonb; v_admin boolean:=false;
  v_page integer:=greatest(coalesce(p_page,1),1);
  v_size integer:=least(greatest(coalesce(p_page_size,50),10),100);
  v_search text:=nullif(btrim(coalesce(p_search,'')),'');
  v_result jsonb;
  v_peut_lire_kyc boolean:=false;
begin
  if auth.uid() is null then raise exception 'Session requise.'; end if;
  v_access:=public.rocy_mes_acces();
  v_admin:=coalesce((v_access->>'est_admin_principal')::boolean,false);
  v_peut_lire_kyc:=v_admin or public.rocy_a_permission('kyc.gerer');
  if not v_admin and (
    coalesce((v_access->>'connecte')::boolean,false) is distinct from true
    or coalesce((v_access->>'actif')::boolean,false) is distinct from true
    or coalesce(v_access->>'role','')<>'service_client'
  ) then raise exception 'Accès réservé à l’administrateur principal et au service clients.'; end if;

  with base as (
    select p.id,coalesce(nullif(p.nom_complet,''),nullif(p.nom,''),'Sans nom') nom,
      coalesce(au.email,p.email) email,p.telephone,p.role,p.ville,p.created_at,
      coalesce(p.type_vendeur,'particulier') type_vendeur,p.nom_entreprise,
      p.pays_entreprise,p.ville_entreprise,p.telephone_entreprise,p.email_entreprise,
      p.ifu_entreprise,p.rccm_entreprise,p.gerant_prenom,p.gerant_nom,p.adresse_entreprise,
      coalesce(p.entreprise_statut_kyc,'non_soumis') entreprise_statut_kyc,
      coalesce(p.compte_bloque,false) compte_bloque,
      coalesce(au.email_confirmed_at is not null and lower(coalesce(au.email,p.email,'')) not like '%@rocyinter.bj',false) email_verifie,
      coalesce(p.tel_verifie,false) tel_verifie,
      coalesce(d.statut,case when coalesce(p.kyc_verifie,false) then 'verifie' when p.kyc_statut in ('verifie','refuse','en_attente') then p.kyc_statut else 'non_soumis' end) kyc_statut,
      coalesce(d.document_type,p.kyc_type) document_type,
      case when v_admin then nullif(p.kyc_numero,'') when nullif(p.kyc_numero,'') is not null then '**** ****'
        when d.document_number_ciphertext is not null then '••••' else null end numero_piece_affiche,
      d.id dossier_id,coalesce(d.document_number_ciphertext is not null,false) numero_piece_chiffre_disponible,
      case when d.id is null then p.kyc_date else d.date_decision end date_decision,d.decide_par,
      case when d.decide_par is not null then coalesce(nullif(ap.nom_complet,''),nullif(ap.nom,''),'Administrateur') else null end decide_par_nom
    from public.profils p
    left join auth.users au on au.id=p.id
    left join lateral (select k.id,k.statut,k.document_type,k.date_decision,k.decide_par,k.document_number_ciphertext
      from public.rocy_dossiers_kyc k where k.user_id=p.id
      order by coalesce(k.date_soumission,k.created_at) desc,k.created_at desc limit 1) d on true
    left join public.profils ap on ap.id=d.decide_par
  ),
  stats as (
    select count(*)::integer total,
      count(*) filter(where email_verifie or tel_verifie)::integer comptes_verifies,
      count(*) filter(where not email_verifie and not tel_verifie)::integer comptes_non_verifies,
      count(*) filter(where kyc_statut='verifie')::integer kyc_valides,
      count(*) filter(where kyc_statut<>'verifie')::integer kyc_non_valides,
      count(*) filter(where kyc_statut='en_attente')::integer kyc_en_attente,
      count(*) filter(where kyc_statut='refuse')::integer kyc_refuses,
      count(*) filter(where kyc_statut='non_soumis')::integer kyc_non_soumis,
      count(*) filter(where role='vendeur')::integer vendeurs,
      count(*) filter(where role='acheteur')::integer acheteurs,
      count(*) filter(where role='vendeur' and type_vendeur='entreprise')::integer vendeurs_entreprise,
      count(*) filter(where role='vendeur' and type_vendeur='particulier')::integer vendeurs_particuliers,
      count(*) filter(where compte_bloque)::integer comptes_bloques,
      (select count(*)::integer from public.profils p
        where p.role='vendeur' and public.rocy_pro_est_actif(p.id)) comptes_pro_actifs,
      (select count(*)::integer from public.profils p
        where p.role='vendeur' and not public.rocy_pro_est_actif(p.id)) comptes_gratuits_actifs,
      (select count(distinct b.produit_id)::integer from public.boosts b
        where b.produit_id is not null and b.statut='actif'
          and b.date_debut<=now() and b.date_fin>now()) produits_boostes_actifs,
      case when v_admin then (select count(*) filter(where recent.action='visite_page')::integer from
        (select l.action from public.logs l order by l.created_at desc nulls last,l.id desc limit 500) recent)
      else null end visites_connectees_500
    from base
  ),
  filtered as (
    select * from base
    where (v_search is null or nom ilike '%'||v_search||'%' or coalesce(nom_entreprise,'') ilike '%'||v_search||'%'
      or coalesce(email,'') ilike '%'||v_search||'%' or coalesce(telephone,'') ilike '%'||v_search||'%'
      or coalesce(ville,'') ilike '%'||v_search||'%')
      and (nullif(p_role,'') is null or p_role='tous' or role=p_role)
      and (nullif(p_email_status,'') is null or p_email_status='tous'
        or (p_email_status='verifie' and email_verifie) or (p_email_status='non_verifie' and not email_verifie))
      and (nullif(p_phone_status,'') is null or p_phone_status='tous'
        or (p_phone_status='verifie' and tel_verifie) or (p_phone_status='non_verifie' and not tel_verifie))
      and (nullif(p_kyc_status,'') is null or p_kyc_status='tous' or kyc_statut=p_kyc_status)
  ),
  page_rows as (select * from filtered order by created_at desc nulls last,id limit v_size offset (v_page-1)*v_size)
  select jsonb_build_object(
    'comptes',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'nom',nom,'email',email,'telephone',telephone,'role',role,'ville',ville,'created_at',created_at,
      'email_verifie',email_verifie,'tel_verifie',tel_verifie,'kyc_statut',kyc_statut,'document_type',document_type,
      'numero_piece_affiche',numero_piece_affiche,'numero_piece_chiffre_disponible',numero_piece_chiffre_disponible,
      'dossier_id',dossier_id,'date_decision',date_decision,'decide_par',decide_par,'decide_par_nom',decide_par_nom,
      'type_vendeur',type_vendeur,'nom_entreprise',nom_entreprise,'pays_entreprise',pays_entreprise,
      'ville_entreprise',ville_entreprise,'telephone_entreprise',telephone_entreprise,'email_entreprise',email_entreprise,
      'ifu_entreprise',case when v_peut_lire_kyc then ifu_entreprise when ifu_entreprise is not null then '••••' else null end,
      'rccm_entreprise',case when v_peut_lire_kyc then rccm_entreprise when rccm_entreprise is not null then '••••' else null end,
      'gerant_prenom',gerant_prenom,'gerant_nom',gerant_nom,'adresse_entreprise',adresse_entreprise,
      'entreprise_statut_kyc',entreprise_statut_kyc,'compte_bloque',compte_bloque
    ) order by created_at desc nulls last,id) from page_rows),'[]'::jsonb),
    'total_filtre',(select count(*) from filtered),'page',v_page,'page_size',v_size,'stats',(select to_jsonb(stats) from stats)
  ) into v_result;
  return v_result;
end;
$function$;

REVOKE ALL ON FUNCTION public.rocy_admin_comptes_inscrits(integer,integer,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_comptes_inscrits(integer,integer,text,text,text,text,text) TO authenticated, service_role;
