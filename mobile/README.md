# ROCYINTER — application mobile

Application Android du marketplace ROCYINTER, construite avec Capacitor 9.1.1 (Android 8+).

## Architecture

- Identifiant Android : `com.rocyinter.marketplace`
- Nom affiché : `ROCYINTER`
- Le site existant est embarqué dans `public/` au moment du build.
- Les pages continuent d'utiliser le client Supabase public existant et les RPC/RLS du projet ROCYINTER.
- Aucun secret serveur ni clé service_role ne doit être ajouté à l'application.
- Le projet Supabase existant reste la source unique des comptes, commandes, annonces et paiements.

## Build Android local

Prérequis : Node.js 24+, npm, Android Studio et Android SDK.

Depuis ce dossier :

```bash
npm install
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

Avant `cap sync`, copier les fichiers du site dans `public/` en conservant leur arborescence relative. Le workflow GitHub Actions réalise cette étape automatiquement et publie l'APK de test comme artefact.

## Sécurité et publication

- L'APK de debug est destiné aux tests, pas à la publication Play Store.
- Une version Play Store nécessitera une signature de production conservée dans des secrets GitHub, jamais dans le dépôt.
- Les tests réels de connexion, paiement, téléversement et notifications doivent être effectués sur appareil Android avant publication.
