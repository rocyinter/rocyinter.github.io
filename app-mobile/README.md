# ROCYINTER Mobile

Application mobile **native** Android et iOS, indépendante du site web. Cette application n'est pas une WebView et ne réutilise pas les pages HTML du site.

## Socle technique

- Expo SDK 58 / React Native 0.88 / TypeScript strict.
- Client Supabase dédié à l'application native, avec session persistante sur l'appareil.
- Backend Supabase existant : aucune migration ni modification du projet Supabase n'est effectuée par ce socle.
- Identifiants d'application provisoires : `com.rocyinter.app` (à confirmer avant publication sur les stores).

## Démarrage

1. Installer une version Node.js compatible avec Expo SDK 58.
2. Copier `.env.example` vers `.env` et renseigner l'URL Supabase et la clé publique anon/publishable.
3. Installer les dépendances du routeur natif avec `npx expo install react-native-safe-area-context react-native-screens expo-linking expo-constants expo-status-bar`.
4. Installer les dépendances du projet avec `npm install`.
5. Vérifier l’alignement des versions avec `npx expo install --check` et `npx expo-doctor`.
6. Lancer `npm start`.

## Sécurité et compatibilité métier

- Aucune clé `service_role`, clé privée ou secret de paiement dans l'application.
- Les autorisations, rôles, paiements, commandes, KYC et opérations financières restent contrôlés côté serveur par les politiques RLS, RPC et Edge Functions existantes.
- Le stockage local et l'état de l'interface ne sont jamais considérés comme une preuve d'autorisation.
- Le compte récupère son état via la fonction existante `rocy_mes_acces`; le profil personnel est lu uniquement pour l'utilisateur connecté et reste protégé par RLS.
- Préserver les règles actuelles de ROCYINTER : profils acheteur/vendeur, collaborateurs, commissions, abonnements, boosts, FedaPay, séquestre, livraisons, retraits, litiges et KYC.
- Les évolutions du schéma Supabase feront l'objet d'un audit et d'une autorisation distincts.

## Parcours déjà posés

- Sélecteur de langue natif avec mémorisation du choix : français, anglais, espagnol, portugais, allemand, arabe et yoruba.
- Catalogue public natif : lecture des seuls articles `produits.statut = en_ligne`, conformément à la politique RLS publique existante.
- Fiche produit native, avec affichage des informations et photos disponibles.
- Connexion par e-mail/mot de passe ou téléphone via la fonction Edge `rocy-connexion-telephone` existante.
- Inscription acheteur/vendeur, vendeur particulier/entreprise, téléphone seul ou e-mail, avec les métadonnées du parcours web.
- Restauration de session, récupération de l'accès via RPC et espace « Mon compte » en lecture du profil personnel.

## Organisation

- `app/` : navigation native Expo Router et écrans.
- `src/lib/supabase.ts` : client Supabase de l'application.
- `src/lib/auth.tsx` : session native et contexte du compte.
- `src/types/access.ts` : types des profils, rôles collaborateurs et instantané d'accès.
- Les modules métier et écrans seront ajoutés progressivement après vérification des RPC, Edge Functions, règles RLS et parcours existants.

## Règle de livraison

Développement sur `feature/rocyinter-native-app`. Aucun changement direct sur `main`, aucune fusion, publication sur les stores ou modification du site sans autorisation explicite.
