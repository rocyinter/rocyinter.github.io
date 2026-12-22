# Couche SEO Edge ROCYINTER

## Objectif

Cette Worker Cloudflare fournit un vrai HTML initial pour les fiches d'annonces publiques. Les robots de partage et les moteurs reçoivent ainsi le titre, la description, l'image, l'URL canonique et les données structurées avant toute exécution JavaScript.

Le site principal reste hébergé sur GitHub Pages. Le Worker de production traite actuellement les requêtes du domaine et enrichit les URL de fiches ; il ne remplace ni le site, ni Supabase, ni Brevo.

## Fonctionnement

- URL canonique d'une annonce : `https://rocyinter.com/annonce/{id}/{slug}`.
- Les anciennes URL `article.html?id={id}` sont redirigées en 301 vers la nouvelle URL.
- Le Worker lit uniquement la vue publique `rocy_catalogue_public`, avec la clé Supabase publishable/anon.
- Il récupère le fichier HTML `article.html` depuis `raw.githubusercontent.com` (source GitHub Pages), sans repasser par `rocyinter.com` et donc sans rappeler la route Worker.
- Il ne transmet aucun cookie ni en-tête d’authentification du visiteur à GitHub. Le HTML est ensuite enrichi côté serveur ; les scripts existants continuent de charger depuis le domaine public grâce à la balise `<base>`.
- Une annonce absente ou non publiée renvoie une 404 avec `noindex`.
- Les autres pages continuent d'être servies par l'origine existante.
- Le Worker de prévisualisation doit utiliser un nom distinct (`rocyinter-seo-edge-preview`) et lire la version `article.html` de la branche de travail. Il ne doit recevoir aucune route du domaine public.
- Le Worker de production (`rocyinter-seo-edge`) est déjà attaché aux routes `rocyinter.com/*` et `www.rocyinter.com/*`. Il intercepte donc toutes les requêtes de ces hôtes et transmet les chemins non SEO à l'origine avec `fetch(request)`.
- Les routes de production étant déjà actives, le sitemap doit publier les URL canoniques `/annonce/{id}/{slug}` et non les anciennes URL `article.html?id=...` qui redirigent.

## Configuration locale

1. Installer Wrangler dans un environnement de développement.
2. Définir le secret Worker `SUPABASE_PUBLISHABLE_KEY` avec la clé publishable/anon du projet ROCYINTER. Ne jamais utiliser la clé service_role.
3. Les variables `SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY` sont lues par le Worker. `GITHUB_PAGES_HTML_URL` désigne le fichier HTML brut sur GitHub (`raw.githubusercontent.com`) ; il ne doit jamais pointer vers `rocyinter.com`.
4. Lancer les tests avec `node --test cloudflare/worker.test.mjs`.
5. Lancer un aperçu local avec Wrangler et vérifier au minimum une annonce publiée, une annonce indisponible et une ancienne URL.

Exemple de création du secret (à exécuter uniquement dans le terminal du propriétaire du compte Cloudflare) :

```sh
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
```

## État Cloudflare vérifié le 22 décembre 2026

Les routes de production sont déjà actives sur `rocyinter.com/*` et `www.rocyinter.com/*`, attachées au Worker `rocyinter-seo-edge`. Le Worker de production lit actuellement `article.html` depuis la branche `work/seo-international-catalogue`. Le fichier `article.html` a été comparé sur `main` et cette branche : les deux versions ont exactement le même SHA au moment du contrôle.

Le workflow de prévisualisation ne doit plus déployer sur le Worker de production. Il utilise désormais un nom distinct `rocyinter-seo-edge-preview`, sans route de domaine public. La source du Worker de production devra être stabilisée sur `main` lors d'une mise à jour contrôlée de ses bindings, en conservant le secret `SUPABASE_PUBLISHABLE_KEY`.

Le sitemap publié contient encore l'ancienne URL `article.html?id=14`, qui redirige vers l'URL canonique `/annonce/14/prestations-de-services`. Le générateur doit publier les URL canoniques après vérification du fonctionnement réel des routes.

Les deux routes de production actuellement observées sont `rocyinter.com/*` et `www.rocyinter.com/*`. Elles doivent rester attachées au Worker de production `rocyinter-seo-edge`. Ne pas créer de Custom Domain ni modifier les enregistrements DNS GitHub Pages dans le cadre de cette correction.

Le sitemap doit maintenant publier les URL canoniques `/annonce/{id}/{slug}` puisque les routes de production sont déjà actives. Le workflow de génération a été réglé sur `ROCY_SEO_ROUTES_ACTIVE=true`; il sera exécuté sur `main` après intégration contrôlée de cette branche.

## Limite multilingue

Cette première couche Edge publie la version française des annonces. Elle ne crée pas de fausses pages `/en/`, `/es/`, `/pt/`, `/de/`, `/ar/` ou `/yo/` et n'ajoute aucun `hreflang` tant que le contenu réellement traduit et les URL correspondantes ne sont pas disponibles.
