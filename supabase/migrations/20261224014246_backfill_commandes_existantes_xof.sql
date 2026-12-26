UPDATE public.commandes
SET montant_articles_original = COALESCE(montant_articles_original, montant_articles, total),
    devise_articles_original = COALESCE(devise_articles_original, 'XOF'),
    frais_livraison_original = COALESCE(frais_livraison_original, frais_livraison_total, 0),
    devise_livraison_original = COALESCE(devise_livraison_original, 'XOF')
WHERE montant_articles_original IS NULL OR devise_articles_original IS NULL;

UPDATE public.transactions t
SET montant_articles_original = COALESCE(t.montant_articles_original, t.montant_articles, t.montant_total),
    devise_articles_original = COALESCE(t.devise_articles_original, 'XOF'),
    frais_livraison_original = COALESCE(t.frais_livraison_original, c.frais_livraison_total, 0),
    devise_livraison_original = COALESCE(t.devise_livraison_original, 'XOF')
FROM public.commandes c
WHERE c.id=t.commande_id
  AND (t.montant_articles_original IS NULL OR t.devise_articles_original IS NULL);
