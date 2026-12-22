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

- Les routes de production sont déjà actives : `rocyinter.com/*` et `www.rocyinter.com/*`, toutes deux attachées à `rocyinter-seo-edge`.
- Les deux routes ont `request_limit_fail_open=true`. Ne pas ajouter de routes concurrentes ni modifier les enregistrements DNS pour cette correction.
- Le Worker de prévisualisation est distinct : `rocyinter-seo-edge-preview`, disponible sur `workers.dev`, sans route de domaine.
- Le workflow GitHub de prévisualisation a terminé avec succès : vérification syntaxique, tests du Worker et déploiement sur `workers.dev` uniquement.
- Le workflow de sitemap sur `main` utilise maintenant `ROCY_SEO_ROUTES_ACTIVE=true`. Sa dernière exécution a réussi et le sitemap publié dans le dépôt contient l'URL canonique de l'annonce 14.
- Le déploiement Vercel du commit de correction du sitemap est à l'état `READY`.

## Liaison HTML du Worker de production

Le binding `GITHUB_PAGES_HTML_URL` du Worker de production pointe encore vers :

`https://raw.githubusercontent.com/rocyinter/rocyinter.github.io/work/seo-international-catalogue/article.html`

Au contrôle du 22 décembre 2026, le SHA de `article.html` est identique sur `main` et sur la branche de travail. Le fonctionnement actuel est donc aligné, mais la liaison devra être stabilisée vers `main/article.html` lors d'une intervention Cloudflare de production explicitement autorisée.

**Important :** le binding `SUPABASE_PUBLISHABLE_KEY` est un secret Cloudflare (`secret_text`). Ne jamais le remplacer par une valeur vide ni écraser les bindings lors d'une mise à jour. Toute opération future devra préserver ce secret. Ne jamais utiliser la clé Supabase `service_role` dans le Worker.

## Configuration et déploiement

- Le `wrangler.toml` de `main` nomme le Worker de production `rocyinter-seo-edge`.
- Le `wrangler.toml` de `work/seo-international-catalogue` nomme le Worker isolé `rocyinter-seo-edge-preview`.
- Le workflow `seo-edge-deploy-preview.yml` ne déploie que depuis la branche de prévisualisation et sur `workers.dev`.
- Ne pas lancer un déploiement Wrangler depuis `main` sans intention explicite de mettre à jour le Worker de production.
- Les routes Cloudflare sont gérées dans la zone, pas dans le fichier Wrangler ; conserver les deux routes actuellement observées.
- Aucun changement DNS ni création de Custom Domain n'est requis pour le fonctionnement actuel.

## Limite multilingue

La couche SEO publie actuellement la version française des annonces. Elle ne crée pas de fausses pages `/en/`, `/es/`, `/pt/`, `/de/`, `/ar/` ou `/yo/` et n'ajoute pas de `hreflang` tant que les contenus traduits et leurs URL réelles ne sont pas disponibles.
