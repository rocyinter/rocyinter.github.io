# Couche SEO Edge ROCYINTER

## Objectif

Le Worker Cloudflare fournit un HTML initial complet pour les fiches d'annonces publiques : titre, description, image, URL canonique et données structurées. Le site principal reste hébergé sur GitHub Pages ; le Worker ne remplace ni le site, ni Supabase, ni Brevo.

## Fonctionnement

- URL canonique : `https://rocyinter.com/annonce/{id}/{slug}`.
- Les anciennes URL `article.html?id={id}` sont redirigées en 301 vers l'URL canonique.
- Le Worker lit la vue publique `rocy_catalogue_public` avec la clé publishable Supabase, jamais la clé `service_role`.
- Il récupère `article.html` depuis `raw.githubusercontent.com`, sans rappeler le domaine `rocyinter.com`.
- Il ne transmet aucun cookie ni en-tête d'authentification du visiteur à GitHub.
- Une annonce absente ou non publiée renvoie une 404 avec `noindex`.
- Les autres pages et méthodes sont transmises à l'origine existante.

## État vérifié le 22 décembre 2026

- Les routes de production sont actives : `rocyinter.com/*` et `www.rocyinter.com/*`, toutes deux attachées à `rocyinter-seo-edge`, avec `request_limit_fail_open=true`.
- Le Worker de prévisualisation est distinct : `rocyinter-seo-edge-preview`, disponible sur `workers.dev`, sans route de domaine.
- Le workflow GitHub de prévisualisation a terminé avec succès : tests du Worker et déploiement sur `workers.dev` uniquement.
- Le sitemap sur `main` utilise `ROCY_SEO_ROUTES_ACTIVE=true`. Sa dernière exécution a réussi et le sitemap contient l'URL canonique de l'annonce 14.
- Le dernier build GitHub Pages du dépôt a réussi.
- Aucun DNS ni route de production n'a été modifié pendant ces corrections.

## Liaison HTML du Worker de production

Le binding `GITHUB_PAGES_HTML_URL` du Worker de production pointe maintenant vers :

`https://raw.githubusercontent.com/rocyinter/rocyinter.github.io/main/article.html`

La mise à jour a créé la version `a468c556-6f94-455e-b388-539e3349bddf`, actuellement déployée à 100 %. Son empreinte de code est identique à celle de la version précédente : seul le binding HTML a changé.

Les trois bindings ont été vérifiés :
- `GITHUB_PAGES_HTML_URL` : URL de `main/article.html`.
- `SUPABASE_URL` : URL du projet ROCYINTER.
- `SUPABASE_PUBLISHABLE_KEY` : toujours présent en `secret_text`, sans lecture ni exposition de sa valeur.

**Important :** ne jamais remplacer le secret `SUPABASE_PUBLISHABLE_KEY` par une valeur vide ni écraser les bindings lors d'une mise à jour. Ne jamais utiliser la clé Supabase `service_role` dans le Worker.

## Configuration et déploiement

- Le `wrangler.toml` de `main` nomme le Worker de production `rocyinter-seo-edge`.
- Le `wrangler.toml` de `work/seo-international-catalogue` nomme le Worker isolé `rocyinter-seo-edge-preview`.
- Le workflow `seo-edge-deploy-preview.yml` ne déploie que depuis la branche de prévisualisation et sur `workers.dev`.
- Ne pas lancer un déploiement Wrangler depuis `main` sans intention explicite de mettre à jour le Worker de production.
- Les routes Cloudflare sont gérées dans la zone, pas dans le fichier Wrangler ; conserver les deux routes actuellement observées.
- Aucun changement DNS ni création de Custom Domain n'est requis.

## Limite multilingue

La couche SEO publie actuellement la version française des annonces. Elle ne crée pas de fausses pages `/en/`, `/es/`, `/pt/`, `/de/`, `/ar/` ou `/yo/` et n'ajoute pas de `hreflang` tant que les contenus traduits et leurs URL réelles ne sont pas disponibles.
