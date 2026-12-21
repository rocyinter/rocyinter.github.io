CREATE OR REPLACE FUNCTION public.rocy_entreprise_enregistrer_document(p_document_type text, p_object_path text, p_mime_type text, p_file_size bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'storage', 'pg_temp'
AS $function$
declare v_id uuid; v_uid uuid:=auth.uid(); v_email text;
begin
  if v_uid is null then raise exception 'Connexion obligatoire.'; end if;
  if p_document_type not in ('ifu','rccm','autre_legal')
     or p_mime_type not in ('application/pdf','image/jpeg','image/png','image/webp')
     or p_file_size is null or p_file_size<1 or p_file_size>6291456
     or p_object_path is null or length(p_object_path)>500
     or split_part(p_object_path,'/',1)<>v_uid::text
     or split_part(p_object_path,'/',2) not in ('ifu','rccm','autre_legal') then
    raise exception 'Document d’entreprise invalide.';
  end if;
  select email into v_email from public.profils
  where id=v_uid and role='vendeur' and type_vendeur='entreprise';
  if not found then raise exception 'Dépôt réservé aux vendeurs entreprise.'; end if;
  if not exists(select 1 from storage.objects o where o.bucket_id='rocy-documents-entreprise' and o.name=p_object_path) then
    raise exception 'Fichier introuvable dans le stockage privé.';
  end if;
  insert into public.rocy_documents_entreprise(user_id,document_type,object_path,mime_type,file_size)
  values(v_uid,p_document_type,p_object_path,p_mime_type,p_file_size)
  returning id into v_id;
  update public.profils set entreprise_statut_kyc='en_attente' where id=v_uid;
  insert into public.logs(user_id,action,details,email,page,created_at,date)
  values(v_uid,'document_entreprise_soumis','Dépôt privé d’un justificatif légal : '||p_document_type,v_email,'profil',now(),now());
  return v_id;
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

REVOKE ALL ON FUNCTION public.rocy_entreprise_enregistrer_document(text,text,text,bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rocy_admin_decider_document_entreprise(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_entreprise_enregistrer_document(text,text,text,bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rocy_admin_decider_document_entreprise(uuid,text,text) TO authenticated, service_role;
