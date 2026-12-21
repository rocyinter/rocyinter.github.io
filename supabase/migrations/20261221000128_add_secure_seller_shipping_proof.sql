-- Preuve d'expédition privée, limitée à la commande du vendeur.
ALTER TABLE public.commandes
  ADD COLUMN IF NOT EXISTS preuve_envoi text,
  ADD COLUMN IF NOT EXISTS note_envoi text,
  ADD COLUMN IF NOT EXISTS date_envoi timestamptz,
  ADD COLUMN IF NOT EXISTS transporteur_autre text,
  ADD COLUMN IF NOT EXISTS telephone_livreur text;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('preuves_expedition','preuves_expedition',false,5242880,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS vendeur_depose_preuve_expedition_commande_autorisee ON storage.objects;
CREATE POLICY vendeur_depose_preuve_expedition_commande_autorisee
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='preuves_expedition'
  AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
  AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  AND EXISTS(SELECT 1 FROM public.commandes c
    WHERE c.id=((storage.foldername(name))[2])::uuid
      AND c.vendeur_id=(SELECT auth.uid()) AND c.statut='paiement_confirme')
);

DROP POLICY IF EXISTS participants_lisent_preuves_expedition ON storage.objects;
CREATE POLICY participants_lisent_preuves_expedition
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='preuves_expedition'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  AND EXISTS(SELECT 1 FROM public.commandes c
    WHERE c.id=((storage.foldername(name))[2])::uuid
      AND (c.vendeur_id=(SELECT auth.uid()) OR c.acheteur_id=(SELECT auth.uid())
        OR public.rocy_a_permission('commandes.lire')))
);

CREATE OR REPLACE FUNCTION public.rocy_vendeur_declarer_expedition(p_commande_id uuid, p_transporteur text, p_numero_colis text, p_transporteur_autre text, p_telephone_livreur text, p_preuve_envoi text, p_note text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid;
  v_statut text;
  v_transporteur text;
  v_nom_autre text;
  v_telephone text;
begin
  v_uid := auth.uid();

  if v_uid is null then
    raise exception 'Connexion obligatoire.';
  end if;

  v_transporteur := trim(coalesce(p_transporteur, ''));
  v_nom_autre := nullif(trim(coalesce(p_transporteur_autre, '')), '');
  v_telephone := nullif(trim(coalesce(p_telephone_livreur, '')), '');

  if length(v_transporteur) < 2 or length(trim(coalesce(p_numero_colis, ''))) < 2 then
    raise exception 'Transporteur et numéro de colis obligatoires.';
  end if;

  if lower(v_transporteur) = 'autre' then
    if v_nom_autre is null or length(v_nom_autre) > 120 then
      raise exception 'Précise le nom du livreur ou de la société de livraison.';
    end if;
  else
    v_nom_autre := null;
  end if;

  if v_telephone is not null and length(v_telephone) > 30 then
    raise exception 'Le numéro du livreur est trop long.';
  end if;

  if p_note is not null and length(p_note) > 500 then
    raise exception 'La note ne doit pas dépasser 500 caractères.';
  end if;

  if p_preuve_envoi is not null then
    if length(p_preuve_envoi) > 500
       or p_preuve_envoi !~ (
         '^' || v_uid::text || '/' || p_commande_id::text || '/[^/]+$'
       )
       or not exists (
         select 1
         from storage.objects o
         where o.bucket_id = 'preuves_expedition'
           and o.name = p_preuve_envoi
       ) then
      raise exception 'La photo de preuve est invalide ou introuvable.';
    end if;
  end if;

  select c.statut
    into v_statut
  from public.commandes c
  where c.id = p_commande_id
    and c.vendeur_id = v_uid
  for update;

  if not found then
    raise exception 'Commande introuvable ou accès interdit.';
  end if;

  if v_statut <> 'paiement_confirme' then
    raise exception 'Expédition impossible : paiement non confirmé.';
  end if;

  update public.commandes
  set statut = 'envoye',
      transporteur = v_transporteur,
      transporteur_autre = v_nom_autre,
      telephone_livreur = v_telephone,
      numero_colis = trim(p_numero_colis),
      preuve_envoi = p_preuve_envoi,
      note_envoi = nullif(trim(coalesce(p_note, '')), ''),
      date_envoi = now()
  where id = p_commande_id
    and vendeur_id = v_uid;

  return true;
end;
$function$;

REVOKE ALL ON FUNCTION public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rocy_vendeur_declarer_expedition(uuid,text,text,text,text,text,text) TO authenticated, service_role;
