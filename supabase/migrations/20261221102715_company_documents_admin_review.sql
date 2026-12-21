CREATE OR REPLACE FUNCTION public.rocy_admin_lister_documents_entreprise(p_user_id uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if p_user_id is null or not public.rocy_a_permission('kyc.gerer') then
    raise exception 'Accès interdit.';
  end if;
  return query
  select jsonb_build_object(
    'id',d.id,'user_id',d.user_id,'document_type',d.document_type,
    'object_path',d.object_path,'mime_type',d.mime_type,'file_size',d.file_size,
    'statut',d.statut,'motif_decision',d.motif_decision,'soumis_le',d.soumis_le,
    'decide_le',d.decide_le,'decide_par',d.decide_par
  )
  from public.rocy_documents_entreprise d
  where d.user_id=p_user_id
  order by d.soumis_le desc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.rocy_admin_decider_document_entreprise(p_document_id uuid, p_decision text, p_motif text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_doc public.rocy_documents_entreprise%rowtype;
  v_motif text:=nullif(btrim(p_motif),'');
  v_email text;
  v_ifu_statut text;
  v_rccm_statut text;
begin
  if not public.rocy_a_permission('kyc.gerer') then raise exception 'Accès interdit.'; end if;
  if p_document_id is null or p_decision not in ('verifie','refuse')
     or (p_decision='refuse' and (v_motif is null or length(v_motif)<5 or length(v_motif)>1000)) then
    raise exception 'Décision invalide.';
  end if;
  select * into v_doc from public.rocy_documents_entreprise where id=p_document_id for update;
  if not found or v_doc.statut<>'en_attente' then raise exception 'Document absent ou déjà traité.'; end if;
  select email into v_email from public.profils where id=v_doc.user_id;
  update public.rocy_documents_entreprise
  set statut=p_decision,motif_decision=v_motif,decide_le=now(),decide_par=auth.uid(),updated_at=now()
  where id=p_document_id;

  select statut into v_ifu_statut from public.rocy_documents_entreprise
  where user_id=v_doc.user_id and document_type='ifu'
  order by soumis_le desc,created_at desc limit 1;
  select statut into v_rccm_statut from public.rocy_documents_entreprise
  where user_id=v_doc.user_id and document_type='rccm'
  order by soumis_le desc,created_at desc limit 1;

  if v_ifu_statut='refuse' or v_rccm_statut='refuse' then
    update public.profils set entreprise_statut_kyc='refuse' where id=v_doc.user_id;
  elsif v_ifu_statut='verifie' and v_rccm_statut='verifie' then
    update public.profils set entreprise_statut_kyc='verifie' where id=v_doc.user_id;
  else
    update public.profils set entreprise_statut_kyc='en_attente' where id=v_doc.user_id;
  end if;

  insert into public.logs(user_id,action,details,email,page,created_at,date)
  values(v_doc.user_id,'document_entreprise_'||p_decision,
    coalesce(v_motif,'Décision administrative sur un justificatif : '||v_doc.document_type),
    v_email,'comptes',now(),now());
  return jsonb_build_object('document_id',p_document_id,'statut',p_decision);
end;
$function$;

REVOKE ALL ON FUNCTION public.rocy_admin_lister_documents_entreprise(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_admin_decider_document_entreprise(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_admin_lister_documents_entreprise(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rocy_admin_decider_document_entreprise(uuid,text,text) TO authenticated, service_role;
