create or replace function public.rocy_acheteur_creer_commande_multidevise(
  p_produit_id bigint,
  p_taille text,
  p_qty integer,
  p_frais_livraison numeric default 0,
  p_devise_livraison text default 'XOF'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_id uuid;
  v_prix numeric(18,2);
  v_devise text;
  v_livraison_devise text := upper(coalesce(p_devise_livraison,'XOF'));
begin
  if p_frais_livraison is null
     or p_frais_livraison < 0
     or p_frais_livraison > 9999999999999999.99
     or p_frais_livraison <> round(p_frais_livraison,2)
     or v_livraison_devise not in ('XOF','EUR','USD','GBP','NGN','GHS')
     or (v_livraison_devise = 'XOF' and p_frais_livraison <> trunc(p_frais_livraison)) then
    raise exception 'Frais ou devise de livraison invalides.';
  end if;

  select coalesce(prix_montant,prix::numeric),coalesce(devise_prix,'XOF')
    into v_prix,v_devise
    from public.produits
   where id=p_produit_id and statut='en_ligne';
  if not found then raise exception 'Ce produit est introuvable.'; end if;

  v_id := public.rocy_acheteur_creer_commande(p_produit_id,p_taille,p_qty);

  update public.commandes set
    montant_articles_original=v_prix*p_qty,
    devise_articles_original=v_devise,
    frais_livraison_original=p_frais_livraison,
    devise_livraison_original=v_livraison_devise
  where id=v_id;

  update public.transactions set
    montant_articles_original=v_prix*p_qty,
    devise_articles_original=v_devise,
    frais_livraison_original=p_frais_livraison,
    devise_livraison_original=v_livraison_devise
  where commande_id=v_id;

  return v_id;
end;
$function$;

revoke all on function public.rocy_acheteur_creer_commande_multidevise(bigint,text,integer,numeric,text) from public, anon;
grant execute on function public.rocy_acheteur_creer_commande_multidevise(bigint,text,integer,numeric,text) to authenticated;
