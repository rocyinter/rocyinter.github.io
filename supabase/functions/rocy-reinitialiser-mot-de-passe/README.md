# rocy-reinitialiser-mot-de-passe

Cette Edge Function est conservée sous son ancien nom pour éviter qu'un appel résiduel ne provoque une action sensible.

Elle est volontairement neutralisée : elle répond HTTP 410 (Gone) et ne modifie plus aucun mot de passe.

Le parcours officiel de récupération est celui de `connexion.html`, qui utilise `supabase.auth.resetPasswordForEmail` puis `supabase.auth.updateUser` après retour avec un lien de récupération valide.

Ne pas réintroduire de mot de passe cible codé en dur ni de clé `service_role` dans le navigateur. Toute réactivation nécessiterait une nouvelle analyse de sécurité et une autorisation explicite.
