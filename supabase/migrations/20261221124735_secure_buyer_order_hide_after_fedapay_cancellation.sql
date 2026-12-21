ALTER TABLE public.commandes
  ADD COLUMN IF NOT EXISTS masquee_acheteur boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS masquee_acheteur_le timestamptz;

CREATE OR REPLACE FUNCTION public.rocy_acheteur_masquer_commande_apres_annulation_fedapay(p_commande_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_commande public.commandes%rowtype;
  v_transaction public.transactions%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Action serveur autorisée uniquement.';
  end if;
  if p_commande_id is null then
    raise exception 'Commande invalide.';
  end if;

  select * into v_commande
  from public.commandes
  where id = p_commande_id
  for update;

  if not found then
    raise exception 'Commande introuvable.';
  end if;
  if v_commande.statut <> 'en_attente_paiement' then
    raise exception 'La commande a évolué et ne peut plus être retirée.';
  end if;
  if coalesce(v_commande.masquee_acheteur, false) then
    return jsonb_build_object('success', true, 'commande_id', p_commande_id, 'masquee', true);
  end if;

  select * into v_transaction
  from public.transactions
  where commande_id = p_commande_id
  order by created_at desc
  limit 1
  for update;

  if not found
     or v_transaction.statut_escrow <> 'en_attente_paiement'
     or v_transaction.date_paiement is not null
     or v_transaction.fedapay_transaction_id is null then
    raise exception 'Le paiement ou la commande a évolué. Le retrait est refusé par sécurité.';
  end if;

  update public.commandes
  set masquee_acheteur = true, masquee_acheteur_le = now()
  where id = p_commande_id;

  insert into public.logs(user_id, action, details, email, page, created_at, date)
  select v_commande.acheteur_id, 'commande_masquee_acheteur',
    'Commande impayée retirée après annulation vérifiée auprès de FedaPay; commande et traces financières conservées.',
    p.email, 'acheteur', now(), now()
  from public.profils p
  where p.id = v_commande.acheteur_id;

  return jsonb_build_object('success', true, 'commande_id', p_commande_id, 'masquee', true);
end;
$function$;

REVOKE ALL ON FUNCTION public.rocy_acheteur_masquer_commande_apres_annulation_fedapay(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rocy_acheteur_masquer_commande_apres_annulation_fedapay(uuid) TO service_role;
