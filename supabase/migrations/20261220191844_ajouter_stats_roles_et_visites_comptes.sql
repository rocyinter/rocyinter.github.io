CREATE OR REPLACE FUNCTION public.rocy_admin_comptes_inscrits(
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 50,
  p_search text DEFAULT NULL::text,
  p_role text DEFAULT NULL::text,
  p_email_status text DEFAULT NULL::text,
  p_phone_status text DEFAULT NULL::text,
  p_kyc_status text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_access jsonb;
  v_admin boolean := false;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_size integer := least(greatest(coalesce(p_page_size, 50), 10), 100);
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Session requise.'; end if;
  v_access := public.rocy_mes_acces();
  v_admin := coalesce((v_access->>'est_admin_principal')::boolean, false);
  if not v_admin and (
    coalesce((v_access->>'connecte')::boolean, false) is distinct from true
    or coalesce((v_access->>'actif')::boolean, false) is distinct from true
    or coalesce(v_access->>'role', '') <> 'service_client'
  ) then
    raise exception 'Accès réservé à l’administrateur principal et au service clients.';
  end if;
  with base as (
    select p.id,
      coalesce(nullif(p.nom_complet, ''), nullif(p.nom, ''), 'Sans nom') as nom,
      coalesce(au.email, p.email) as email, p.telephone, p.role, p.ville, p.created_at,
      coalesce(au.email_confirmed_at is not null and lower(coalesce(au.email, p.email, '')) not like '%@rocyinter.bj', false) as email_verifie,
      coalesce(p.tel_verifie, false) as tel_verifie,
      coalesce(d.statut, case when coalesce(p.kyc_verifie, false) then 'verifie' when p.kyc_statut in ('verifie','refuse','en_attente') then p.kyc_statut else 'non_soumis' end) as kyc_statut,
      coalesce(d.document_type, p.kyc_type) as document_type,
      case when v_admin then nullif(p.kyc_numero, '')
        when nullif(p.kyc_numero, '') is not null then '**** ****'
        when d.document_number_ciphertext is not null then '••••' else null end as numero_piece_affiche,
      d.id as dossier_id,
      coalesce(d.document_number_ciphertext is not null, false) as numero_piece_chiffre_disponible,
      case when d.id is null then p.kyc_date else d.date_decision end as date_decision,
      d.decide_par,
      case when d.decide_par is not null then coalesce(nullif(admin_profile.nom_complet, ''), nullif(admin_profile.nom, ''), 'Administrateur') else null end as decide_par_nom
    from public.profils p
    left join auth.users au on au.id = p.id
    left join lateral (
      select k.id, k.statut, k.document_type, k.date_decision, k.decide_par, k.document_number_ciphertext
      from public.rocy_dossiers_kyc k
      where k.user_id = p.id
      order by coalesce(k.date_soumission, k.created_at) desc, k.created_at desc
      limit 1
    ) d on true
    left join public.profils admin_profile on admin_profile.id = d.decide_par
  ),
  stats as (
    select count(*)::integer as total,
      count(*) filter (where email_verifie or tel_verifie)::integer as comptes_verifies,
      count(*) filter (where not email_verifie and not tel_verifie)::integer as comptes_non_verifies,
      count(*) filter (where kyc_statut = 'verifie')::integer as kyc_valides,
      count(*) filter (where kyc_statut <> 'verifie')::integer as kyc_non_valides,
      count(*) filter (where kyc_statut = 'en_attente')::integer as kyc_en_attente,
      count(*) filter (where kyc_statut = 'refuse')::integer as kyc_refuses,
      count(*) filter (where kyc_statut = 'non_soumis')::integer as kyc_non_soumis,
      count(*) filter (where role = 'vendeur')::integer as vendeurs,
      count(*) filter (where role = 'acheteur')::integer as acheteurs,
      case when v_admin then (
        select count(*) filter (where recent.action = 'visite_page')::integer
        from (select l.action from public.logs l order by l.created_at desc nulls last, l.id desc limit 500) recent
      ) else null end as visites_connectees_500
    from base
  ),
  filtered as (
    select * from base
    where (v_search is null or nom ilike '%' || v_search || '%' or coalesce(email, '') ilike '%' || v_search || '%'
      or coalesce(telephone, '') ilike '%' || v_search || '%' or coalesce(ville, '') ilike '%' || v_search || '%')
      and (nullif(p_role, '') is null or p_role = 'tous' or role = p_role)
      and (nullif(p_email_status, '') is null or p_email_status = 'tous'
        or (p_email_status = 'verifie' and email_verifie) or (p_email_status = 'non_verifie' and not email_verifie))
      and (nullif(p_phone_status, '') is null or p_phone_status = 'tous'
        or (p_phone_status = 'verifie' and tel_verifie) or (p_phone_status = 'non_verifie' and not tel_verifie))
      and (nullif(p_kyc_status, '') is null or p_kyc_status = 'tous' or kyc_statut = p_kyc_status)
  ),
  page_rows as (select * from filtered order by created_at desc nulls last, id limit v_size offset (v_page - 1) * v_size)
  select jsonb_build_object(
    'comptes', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'nom', nom, 'email', email, 'telephone', telephone, 'role', role, 'ville', ville, 'created_at', created_at,
      'email_verifie', email_verifie, 'tel_verifie', tel_verifie, 'kyc_statut', kyc_statut, 'document_type', document_type,
      'numero_piece_affiche', numero_piece_affiche, 'numero_piece_chiffre_disponible', numero_piece_chiffre_disponible,
      'dossier_id', dossier_id, 'date_decision', date_decision, 'decide_par', decide_par, 'decide_par_nom', decide_par_nom
    ) order by created_at desc nulls last, id) from page_rows), '[]'::jsonb),
    'total_filtre', (select count(*) from filtered), 'page', v_page, 'page_size', v_size,
    'stats', (select to_jsonb(stats) from stats)
  ) into v_result;
  return v_result;
end;
$function$;
