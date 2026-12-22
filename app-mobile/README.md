# ROCYINTER Mobile

Application mobile **native** Android et iOS, indépendante du site web. Cette application n'est pas une WebView et ne réutilise pas les pages HTML du site.

## Socle technique
- Expo SDK 58 / React Native 0.88 / TypeScript strict.
- Client Supabase natif avec session persistante sur l'appareil.
- Backend Supabase existant : aucune migration ni modification du projet Supabase n'est effectuée par ce socle.
- Identifiants provisoires : com.rocyinter.app (à confirmer avant publication).

## Synchronisation Supabase et GitHub

- L'historique Supabase et le dossier `supabase/migrations` de `main` contiennent chacun 103 migrations ; les 103 versions et leurs noms correspondent exactement.
- Les 18 sources qui manquaient dans `main` ont été reconstituées à partir des définitions et du schéma actuellement déployés, puis ajoutées sous leurs versions réelles. Elles ont été vérifiées dans une transaction annulée sur le projet ; elles n'ont pas été rejouées sur les données de production.
- Le workflow SQL PostgreSQL 17 valide les corrections de paiement manuel, de journal financier, de catalogue public, de fermeture de l'ancienne table `annonces` et de permissions du RPC d'expédition.
- Les 11 Edge Functions actives de Supabase ont toutes leur source `index.ts` dans `main` ; les contenus ont été comparés et correspondent. Les valeurs `verify_jwt` de `supabase/config.toml` correspondent aux 11 fonctions déployées.
- Les visiteurs et acheteurs lisent le catalogue via `rocy_catalogue_public`, dont le propriétaire technique sans connexion ne possède que les droits de lecture des colonnes publiques. Aucun rôle client ne lit directement les colonnes privées de `produits` ; la lecture directe authentifiée est limitée aux annonces du vendeur et aux accès administratifs autorisés par RLS. L'ancienne table `annonces`, vide et non utilisée par les interfaces actuelles, n'est plus accessible aux rôles clients. La table `commissions` reste publique uniquement pour ses barèmes.
- L'ancien RPC d'expédition à cinq paramètres est désactivé pour `anon` et `authenticated`. Les clients utilisent le RPC sécurisé à sept paramètres avec preuve dans le bucket privé. Les pages produit et messagerie obtiennent l'identifiant vendeur par `rocy_lire_vendeur_produit`, sans lire les colonnes privées de la table.

## Démarrage
1. Installer une version Node.js compatible avec Expo SDK 58.
2. Copier .env.example vers .env et renseigner l'URL Supabase et la clé publique anon/publishable.
3. Installer les dépendances Expo avec npx expo install.
4. Installer les dépendances du projet avec npm install.
5. Vérifier avec npx expo install --check, npx expo-doctor et npm run typecheck.
6. Lancer npm start.

## Préparation des builds Android et iOS
- Profils EAS définis dans `eas.json` : développement (client développeur), aperçu interne et production.
- Avant le premier build, associer le projet à un compte Expo/EAS et configurer les variables `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` dans l'environnement EAS. Seule la clé publique anon/publishable est prévue dans l'application ; aucune clé service-role.
- Commandes après association du projet : `npx eas-cli build --profile preview --platform android` et `npx eas-cli build --profile preview --platform ios`.
- Le workflow GitHub Actions prépare un APK Android debug natif depuis `app-mobile`. Aucun build EAS signé de production, aucune publication ni soumission aux stores n'a encore été effectuée.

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
- Restauration de session, espace Mon compte et profil personnel natif : modification du nom, du téléphone et de la ville, changement d’e-mail via Supabase Auth avec confirmation, renvoi du lien de confirmation, photo de profil et demande de vérification manuelle du téléphone via la RPC existante. Les informations légales de l’entreprise restent consultables et les documents privés sont gérés dans l’écran Vérification.
- Messagerie native : liste des discussions, lecture des messages participants sous RLS, ouverture des médias privés via URL signée courte et envoi de texte, photos, vidéos et messages vocaux. Les fichiers utilisent le bucket privé `messages` et ses policies de participants ; limite 15 Mo et 90 secondes pour l'audio. `rocy_messagerie_protection_active` conditionne l'envoi. Le filtre serveur vérifie le texte saisi, mais aucun OCR/transcription ne contrôle encore le contenu des médias, comme sur le site. Les comptes sans e-mail restent soumis aux restrictions RLS.
- Centre administratif natif réservé à l'administrateur principal : traces techniques, signalements masqués, archives de messages, historique administratif et connexions/déconnexions via les RPC existantes. Les actions d'avertissement/blocage déclenchées par une simple détection locale de numéro ne sont pas reprises dans l'application.
- Centre de notifications natif : lecture des notifications personnelles via `rocy_lister_mes_notifications`, compteur des non lues et marquage individuel comme lu via `rocy_notification_marquer_lue` ; les RPC contrôlent le propriétaire côté serveur.
- Conditions générales natives : affichage des neuf sections publiées sur le site et enregistrement de l'acceptation dans `profils.conditions_acceptees`, uniquement pour le compte connecté. Les libellés de l'écran sont traduits dans les sept langues ; le texte juridique source est conservé en français et signalé comme tel.
- Centre de contact et d'aide natif : FAQ filtrables par acheteur/vendeur/paiement, préparation d'un message WhatsApp et accès e-mail ; l'application n'envoie pas le message à la place de l'utilisateur. Interface et FAQ disponibles dans les sept langues.
- Historique des achats via rocy_acheteur_mes_commandes, limité aux commandes de l'utilisateur connecté.
- Détail de commande avec suivi logistique via rocy_livraison_consulter_suivi et consultation de la confirmation de réception.
- Confirmation de réception via rocy_acheteur_confirmer_reception, qui n'effectue aucun déblocage de fonds ; les contrôles d'éligibilité restent côté serveur.
- Ouverture d'un litige acheteur via rocy_ouvrir_litige, proposée dans les 48 heures suivant la confirmation de réception ; le serveur revérifie le paiement, l'escrow, le crédit vendeur en attente et l'absence de litige actif.
- Espace vendeur via rocy_vendeur_mes_commandes, limité aux commandes du vendeur connecté ; déclaration d'expédition via rocy_vendeur_declarer_expedition après paiement confirmé, avec transporteur, numéro de colis, coordonnées facultatives et preuve photo facultative dans le bucket privé preuves_expedition.
- Espace Mes produits avec lecture des seules annonces appartenant au vendeur connecté, modification et suppression ; publication et modification via rocy_publier_produit_avec_photos et rocy_modifier_produit_avec_photos, avec jusqu'à trois photos dans le bucket public photos-produits.
- Le quota gratuit est présenté à partir de rocy_mon_statut_pro et peut être réorganisé via rocy_vendeur_choisir_produits_gratuits : cinq annonces en ligne maximum, les autres sont mises en pause sans suppression.
- Le serveur reste l'autorité pour le statut PRO, le quota, les commissions, le blocage de compte et les autorisations de publication ; l'application ne calcule pas de valeur financière définitive.
- Espace vendeur Mes retraits : demande via `rocy_demander_retrait` (le serveur calcule le solde et réserve les fonds), historique limité aux retraits visibles sous RLS, confirmation de réception du paiement déclaré ou contestation via les RPC vendeur existantes. La référence réelle et la preuve sont exigées lors de la déclaration du paiement manuel par l'administration/financier ; le délai de réponse vendeur reste de 72 heures. Les prérequis d'identité sont revérifiés côté serveur.
- Administration des commandes et de la livraison : consultation via `rocy_admin_lister_commandes_autorisees`, lecture du suivi et ajout d'étapes via les RPC logistiques existantes. Les droits `commandes.lire`, `livraisons.lire` et `livraisons.modifier` sont vérifiés dans l'interface et revérifiés par le serveur ; aucune étape logistique ne libère les fonds.
- Administration financière : transactions paginées, retraits autorisés et journal financier via les RPC existantes. Les rôles habilités peuvent déclarer un paiement manuel avec preuve privée, refuser un retrait ; l'administrateur principal peut confirmer un paiement FedaPay déjà vérifié, résoudre une contestation vendeur et clôturer un retrait après les contrôles serveur. Aucun transfert n'est déclenché par l'application.
- Gestion des abonnements PRO : liste des vendeurs PRO actifs/à régulariser, attribution ou prolongation manuelle avec motif obligatoire et clé d'idempotence, retour au forfait gratuit via les RPC administratives existantes ; écran réservé à l'administrateur principal.
- Vérification manuelle des téléphones : liste des demandes en attente et décision vérifier/refuser via `rocy_lister_verifications_telephone` et `rocy_traiter_verification_telephone`, réservée aux collaborateurs disposant de `telephones.verifier` ou à l'administrateur principal.
- Administration KYC : liste et ouverture temporaire des documents via `rocy-kyc-admin`, validation ou refus motivé des dossiers ; la consultation du numéro de pièce déchiffré reste réservée à l'administrateur principal et exige une référence légale et une justification détaillée.
- Administration des comptes inscrits : écran natif réservé à l’administrateur principal et au service clients, statistiques réelles (total, comptes vérifiés/non vérifiés, KYC validés/non validés et sous-statuts), recherche et filtres paginés, consultation du profil et des documents d’entreprise. Le blocage/déblocage reste réservé à l’administrateur principal ; la consultation du numéro de pièce déchiffré exige également son rôle, une référence légale et une justification.
- Espace acheteur — litiges : écran de liste et dossier individuel, ouverture d'un litige depuis la commande, dépôt de justificatifs dans le bucket privé `preuves_litiges`, transmission via les RPC acheteur et consultation en lecture seule du règlement (remboursement acheteur et retour de marchandise). La RPC de suivi et les règles Storage nécessaires sont déployées dans Supabase.
- Administration mobile des litiges : écran dédié accessible aux collaborateurs autorisés par `litiges.lire`, `litiges.instruire`, `litiges.traiter` et `remboursements.traiter`. Les pièces acheteur sont accessibles via les policies Storage déployées ; remboursements et retours restent soumis aux permissions et aux contrôles RPC.
- Gestion des annonces après publication : page web dédiée `gestion-annonces.html` et écran mobile « Gestion des annonces », accessibles à tous les collaborateurs actifs (tous rôles) et à l'administrateur principal. Les annonces en ligne peuvent être suspendues avec motif obligatoire ou refusées définitivement ; une annonce suspendue peut être réactivée après contrôle. Les annonces suspendues sont retirées du catalogue public et leur motif reste consultable par l'équipe de gestion. Les contrôles d'accès et changements de statut sont exécutés côté serveur par RPC ; les décisions sont tracées. Les noms publics des vendeurs particuliers et entreprises sont synchronisés depuis leur profil vers les annonces, y compris après une modification du profil.
- Écran Vérification : dépôt KYC par URL signée temporaire via rocy-kyc-soumettre, avec contrôle serveur du type, du contenu réel, du poids (6 Mo), chiffrement AES-GCM du numéro de pièce et nettoyage des dépôts abandonnés ; l'application ne lit ni ne stocke le numéro chiffré et n'accède pas aux actions d'administration KYC.
- Pour les vendeurs entreprise, dépôt IFU/RCCM/autre document dans le bucket privé rocy-documents-entreprise, enregistrement via rocy_entreprise_enregistrer_document, consultation de la liste propre au compte sous RLS et ouverture par URL signée de 60 secondes. Aucun document privé n'est exposé publiquement.
- Parcours PRO et BOOST natifs : statut PRO vérifié via rocy_mon_statut_pro, abonnement préparé par rocy-creer-paiement-avantage, BOOST payant de 500 FCFA / 7 jours et BOOST PRO mensuel via rocy_utiliser_boost_pro_mensuel. Les liens FedaPay sont limités à HTTPS sur process.fedapay.com ; le paiement reste confirmé par le serveur/webhook.
- La déclaration d'expédition ne donne pas au vendeur les droits de suivi logistique : les étapes de suivi restent réservées aux collaborateurs autorisés par livraisons.modifier.
- Création d'une commande via rocy_acheteur_creer_commande ; la base recalcule elle-même le prix, la quantité, la commission et le total.
- Préparation du paiement via l'Edge Function rocy-creer-paiement, puis ouverture du lien FedaPay HTTPS uniquement sur process.fedapay.com.
- La confirmation du paiement reste exclusivement pilotée par le webhook FedaPay. Le retour navigateur ou l'état local de l'application ne marque jamais une commande comme payée.
- Au retour de l'application au premier plan après le paiement externe, le détail de commande se recharge automatiquement depuis Supabase. Le webhook FedaPay reste l'unique autorité qui confirme le paiement ; aucun statut reçu dans une URL n'est considéré comme une preuve.

## État de parité avec le site

L'application native Expo est présente dans `main` et partage le même projet Supabase, les mêmes RPC métier et les mêmes contrôles serveur que le site. Les 36 écrans natifs couvrent le catalogue, l'authentification, le profil, les achats et ventes, la publication, les retraits, les livraisons, les litiges, les notifications et les espaces administratifs.

- Catalogue public : le site et l'application lisent `rocy_catalogue_public`. Les visiteurs anonymes ne disposent plus d'un accès direct à toutes les colonnes de `produits` ; seules les colonnes nécessaires à la vue publique leur sont accordées.
- Fiche produit : les informations publiques proviennent de la vue ; l'identifiant du vendeur n'est chargé séparément que pour un utilisateur connecté.
- Devises : l'application intègre le sélecteur XOF, EUR, USD, NGN, GHS et GBP, avec les taux `open.er-api.com`, un cache de 36 heures et les mêmes taux de référence que le site. La conversion est destinée à l'affichage ; les paiements et montants enregistrés restent en XOF.
- Messagerie : lecture et envoi de texte, photos, vidéos et messages vocaux sont intégrés avec le bucket privé et les policies de participants. Les photos sont prévisualisées dans le fil ; les vidéos et audios s'ouvrent via leur URL signée. L'OCR/transcription des médias n'est pas encore disponible sur le site ni dans l'application.
- Litiges acheteur : consultation du règlement, dépôt de preuves et lecture du suivi sont reliés aux RPC et policies Storage déployées.
- Expédition : les clients utilisent le RPC sécurisé à sept paramètres. L'ancien overload qui acceptait une URL de preuve est désactivé pour les rôles clients.

La parité fonctionnelle complète n'est pas encore déclarée : il reste à contrôler les montants convertis sur tous les écrans concernés, les liens profonds d'authentification et les parcours sur appareils Android/iOS réels.

## Limites en attente d'audit
- Le retour FedaPay est préparé et déployé : `rocy-creer-paiement` (version 16) utilise `fedapay-retour.html`, qui renvoie vers `rocyinter://paiement-retour`. La route native recharge ensuite l'état de la commande depuis Supabase ; le statut transmis dans l'URL n'est jamais considéré comme une preuve de paiement. Les essais sur appareils restent à effectuer.
- Les parcours natifs de confirmation e-mail et de récupération de mot de passe sont préparés en PKCE avec retour `rocyinter://auth/callback?flow=confirmation` ou `rocyinter://auth/callback?flow=recovery`. Avant activation, ces deux URL doivent être ajoutées à la liste des redirections autorisées dans Supabase Auth. Cette configuration n’a pas été modifiée en production ; les liens doivent être testés sur un build Android et iOS.
- Les actions logistiques après déclaration d'expédition et la gestion vendeur des retours/annulations restent à auditer avant intégration. Le suivi acheteur des règlements est déployé en lecture seule ; les actions de remboursement et de retour restent soumises aux permissions RPC.

## Organisation
- app/ : navigation native Expo Router et écrans.
- src/lib/supabase.ts : client Supabase natif et polyfill URL.
- src/lib/auth.tsx : session native et contexte du compte.
- src/types/access.ts : rôles et instantané d'accès.

## Audit des dépendances
- Le contrôle CI des dépendances de production est passé : `npm audit --omit=dev` signale zéro vulnérabilité, y compris au seuil modéré.
- Les dépendances transitives vulnérables `minimatch` et `plist` sont corrigées par des overrides compatibles dans `package.json`, sans rétrograder Expo.
- Sur le dernier contrôle réussi : compatibilité Expo, Expo Doctor, TypeScript et bundles Android/iOS ont tous réussi.

## Règle de livraison
`main` est la source de vérité pour le site et l'application native. La branche `feature/rocyinter-native-app` est divergente et ne doit pas être fusionnée aveuglément. Les APK debug sont construits par GitHub Actions ; aucune signature de production ni publication sur les stores n'est effectuée sans validation spécifique.


- Quantité de commande : de 1 à 1 000 articles inclus, conformément à `rocy_acheteur_creer_commande`.


## Retour FedaPay dans l'application native

- Le checkout FedaPay est ouvert dans une session navigateur système superposée à l'application via `expo-web-browser` (`openAuthSessionAsync`).
- Le callback serveur déployé dans `rocy-creer-paiement` (version 16) pointe vers `https://rocyinter.com/fedapay-retour.html`, qui renvoie ensuite vers le schéma natif `rocyinter://paiement-retour`.
- La route native `/paiement-retour` rouvre le détail de la commande et déclenche sa relecture depuis Supabase.
- Le paramètre de statut FedaPay n'est jamais utilisé comme preuve de paiement. Seuls le webhook FedaPay et l'état enregistré côté serveur font autorité.
- `fedapay-retour.html` est présent dans `main` et le code de retour est déployé dans la version 16 de `rocy-creer-paiement`. Il reste à tester le parcours sur appareils Android et iOS.
- Essais obligatoires sur Android et iOS : paiement approuvé, annulé, utilisateur qui ferme le navigateur, retour sans réseau et retour après fermeture/réouverture de l'application.
