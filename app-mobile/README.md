# ROCYINTER Mobile

Application mobile **native** Android et iOS, indépendante du site web. Cette application n'est pas une WebView et ne réutilise pas les pages HTML du site.

## Socle technique
- Expo SDK 58 / React Native 0.88 / TypeScript strict.
- Client Supabase natif avec session persistante sur l'appareil.
- Backend Supabase existant : aucune migration ni modification du projet Supabase n'est effectuée par ce socle.
- Identifiants provisoires : com.rocyinter.app (à confirmer avant publication).

## Démarrage
1. Installer une version Node.js compatible avec Expo SDK 58.
2. Copier .env.example vers .env et renseigner l'URL Supabase et la clé publique anon/publishable.
3. Installer les dépendances Expo avec npx expo install.
4. Installer les dépendances du projet avec npm install.
5. Vérifier avec npx expo install --check, npx expo-doctor et npm run typecheck.
6. Lancer npm start.

## Sécurité et compatibilité métier
- Aucune clé service_role, clé privée ou secret de paiement dans l'application.
- Les autorisations, rôles, paiements, commandes, KYC et opérations financières restent contrôlés côté serveur par RLS, RPC et Edge Functions existantes.
- Le stockage local et l'état de l'interface ne sont jamais considérés comme une preuve d'autorisation.
- L'accès est récupéré via rocy_mes_acces ; le profil personnel est lu uniquement pour l'utilisateur connecté et protégé par RLS.
- Les évolutions du schéma Supabase feront l'objet d'un audit et d'une autorisation distincts.

## Parcours déjà posés
- Sélecteur de langue : français, anglais, espagnol, portugais, allemand, arabe et yoruba.
- Catalogue public et fiche produit natifs ; seuls les articles en ligne sont affichés.
- Prix de la fiche aligné sur produits.prix, valeur utilisée par la RPC de création de commande.
- Connexion e-mail/mot de passe ou téléphone via rocy-connexion-telephone.
- Inscription acheteur/vendeur ; le type particulier/entreprise reste réservé au profil vendeur.
- Restauration de session et espace Mon compte en lecture du profil personnel.
- Historique des achats via rocy_acheteur_mes_commandes, limité aux commandes de l'utilisateur connecté.

## Organisation
- app/ : navigation native Expo Router et écrans.
- src/lib/supabase.ts : client Supabase natif et polyfill URL.
- src/lib/auth.tsx : session native et contexte du compte.
- src/types/access.ts : rôles et instantané d'accès.
- Les opérations de commande et de paiement ne seront activées qu'après audit complet de leurs RPC et Edge Functions.

## Règle de livraison
Développement sur feature/rocyinter-native-app. Aucun changement direct sur main, aucune fusion, publication sur les stores ou modification du site sans autorisation explicite.
