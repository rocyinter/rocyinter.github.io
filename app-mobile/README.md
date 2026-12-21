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

## Préparation des builds Android et iOS
- Profils EAS définis dans `eas.json` : développement (client développeur), aperçu interne et production.
- Avant le premier build, associer le projet à un compte Expo/EAS et configurer les variables `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` dans l'environnement EAS. Seule la clé publique anon/publishable est prévue dans l'application ; aucune clé service-role.
- Commandes après association du projet : `npx eas-cli build --profile preview --platform android` et `npx eas-cli build --profile preview --platform ios`.
- Aucun build EAS n'a encore été lancé ; aucune application n'a été signée, publiée ou soumise aux stores.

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
- Messagerie native : liste des discussions et lecture des messages participants sous RLS, ouverture des médias privés via URL signée courte ; envoi de texte uniquement après confirmation par la RPC `rocy_messagerie_protection_active` que le déclencheur serveur de filtrage est actif. En attendant l'installation de la proposition SQL, l'envoi reste automatiquement désactivé. L'envoi de médias n'est pas activé (pas d'OCR/transcription serveur) et les comptes sans e-mail ne peuvent pas envoyer avec la policy RLS actuelle.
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
- Espace vendeur Mes retraits : demande via rocy_demander_retrait (le serveur calcule le solde et réserve les fonds), historique limité aux retraits visibles sous RLS, confirmation d'un paiement manuel uniquement avec référence et preuve, et contestation via les RPC vendeur existantes. Les prérequis d'identité sont affichés côté application et revérifiés côté serveur ; le numéro actuel doit être vérifié manuellement par le déclencheur existant.
- Administration des commandes et de la livraison : consultation via `rocy_admin_lister_commandes_autorisees`, lecture du suivi et ajout d'étapes via les RPC logistiques existantes. Les droits `commandes.lire`, `livraisons.lire` et `livraisons.modifier` sont vérifiés dans l'interface et revérifiés par le serveur ; aucune étape logistique ne libère les fonds.
- Administration financière : transactions paginées, retraits autorisés et journal financier via les RPC existantes. Les rôles habilités peuvent déclarer un paiement manuel avec preuve privée, refuser un retrait ; l'administrateur principal peut confirmer un paiement FedaPay déjà vérifié, résoudre une contestation vendeur et clôturer un retrait après les contrôles serveur. Aucun transfert n'est déclenché par l'application.
- Gestion des abonnements PRO : liste des vendeurs PRO actifs/à régulariser, attribution ou prolongation manuelle avec motif obligatoire et clé d'idempotence, retour au forfait gratuit via les RPC administratives existantes ; écran réservé à l'administrateur principal.
- Vérification manuelle des téléphones : liste des demandes en attente et décision vérifier/refuser via `rocy_lister_verifications_telephone` et `rocy_traiter_verification_telephone`, réservée aux collaborateurs disposant de `telephones.verifier` ou à l'administrateur principal.
- Administration KYC : liste et ouverture temporaire des documents via `rocy-kyc-admin`, validation ou refus motivé des dossiers ; la consultation du numéro de pièce déchiffré reste réservée à l'administrateur principal et exige une référence légale et une justification détaillée.
- Administration des comptes inscrits : écran natif réservé à l’administrateur principal et au service clients, statistiques réelles (total, comptes vérifiés/non vérifiés, KYC validés/non validés et sous-statuts), recherche et filtres paginés, consultation du profil et des documents d’entreprise. Le blocage/déblocage reste réservé à l’administrateur principal ; la consultation du numéro de pièce déchiffré exige également son rôle, une référence légale et une justification.
- Espace acheteur — litiges : écran de liste et dossier individuel, ouverture d'un litige depuis la commande avec la RPC existante, dépôt de justificatifs dans le bucket privé `preuves_litiges`, puis transmission via les RPC acheteur dédiées. Le suivi en lecture seule du remboursement acheteur et du retour de marchandise est intégré à l'interface ; sa RPC reste uniquement proposée dans `docs/supabase/acheteur-litiges-proposition.sql` et n'est pas disponible en production tant qu'elle n'a pas été testée et autorisée.
- Administration mobile des litiges : écran dédié accessible aux collaborateurs autorisés par `litiges.lire`, `litiges.instruire`, `litiges.traiter` et `remboursements.traiter`. Les pièces acheteur sont ouvrables depuis les références d'instruction lorsque la policy Storage acheteur proposée sera activée ; remboursements et retours restent soumis aux permissions et aux contrôles RPC.
- Refus des annonces après publication : page mobile dédiée « Gestion des annonces », accessible à tous les collaborateurs actifs et à l'administrateur principal. Ils consultent les annonces publiées et peuvent refuser une annonce non conforme avec un motif obligatoire. La liste de modération ne renvoie que les champs nécessaires au contrôle (aucun e-mail, téléphone, adresse privée, donnée KYC ou information de paiement). Le vendeur voit le motif, corrige réellement au moins un champ éditable (texte, prix, catégorie, livraison ou photo) puis peut la soumettre à nouveau ; une resoumission sans modification est refusée côté serveur. La remise en ligne immédiate respecte à nouveau le quota gratuit de cinq annonces, sauf PRO. La publication initiale reste immédiate. La proposition SQL est dans `docs/supabase/refus-annonces-proposition.sql` ; elle n'a pas été exécutée ni testée sur une base de développement ou de production.
- Écran Vérification : dépôt KYC par URL signée temporaire via rocy-kyc-soumettre, avec contrôle serveur du type, du contenu réel, du poids (6 Mo), chiffrement AES-GCM du numéro de pièce et nettoyage des dépôts abandonnés ; l'application ne lit ni ne stocke le numéro chiffré et n'accède pas aux actions d'administration KYC.
- Pour les vendeurs entreprise, dépôt IFU/RCCM/autre document dans le bucket privé rocy-documents-entreprise, enregistrement via rocy_entreprise_enregistrer_document, consultation de la liste propre au compte sous RLS et ouverture par URL signée de 60 secondes. Aucun document privé n'est exposé publiquement.
- Parcours PRO et BOOST natifs : statut PRO vérifié via rocy_mon_statut_pro, abonnement préparé par rocy-creer-paiement-avantage, BOOST payant de 500 FCFA / 7 jours et BOOST PRO mensuel via rocy_utiliser_boost_pro_mensuel. Les liens FedaPay sont limités à HTTPS sur process.fedapay.com ; le paiement reste confirmé par le serveur/webhook.
- La déclaration d'expédition ne donne pas au vendeur les droits de suivi logistique : les étapes de suivi restent réservées aux collaborateurs autorisés par livraisons.modifier.
- Création d'une commande via rocy_acheteur_creer_commande ; la base recalcule elle-même le prix, la quantité, la commission et le total.
- Préparation du paiement via l'Edge Function rocy-creer-paiement, puis ouverture du lien FedaPay HTTPS uniquement sur process.fedapay.com.
- La confirmation du paiement reste exclusivement pilotée par le webhook FedaPay. Le retour navigateur ou l'état local de l'application ne marque jamais une commande comme payée.
- Au retour de l'application au premier plan après le paiement externe, le détail de commande se recharge automatiquement depuis Supabase. Le webhook FedaPay reste l'unique autorité qui confirme le paiement ; aucun statut reçu dans une URL n'est considéré comme une preuve.

## État de parité avec le site

Les parcours natifs déjà présents couvrent notamment le catalogue, l'authentification et la récupération du mot de passe, la modification du profil, les achats et ventes, la publication et la gestion des produits, les paiements FedaPay, les livraisons, les retraits, la vérification KYC, les notifications personnelles, la gestion des collaborateurs, les comptes inscrits et plusieurs espaces administratifs protégés par permissions (commandes/livraisons, finances, KYC, litiges et annonces).

Les modules suivants restent à intégrer ou à finaliser avant de considérer l'application au même niveau fonctionnel que le site :

- Messagerie native : l'écran d'inbox, la lecture des conversations et l'envoi de texte conditionné à la protection serveur sont intégrés. L'envoi reste désactivé tant que le trigger SQL et sa RPC d'état ne sont pas testés puis déployés ; l'envoi de photos/vidéos/audios attend une analyse serveur des médias. Les comptes sans e-mail restent bloqués par la policy RLS actuelle.
- Centre administratif principal : traces, signalements, archives et historique administratif sont intégrés en lecture seule. Les actions de sanction fondées sur une détection côté interface ne sont volontairement pas activées.


- Messagerie native complète (texte, photos, vidéos et messages audio). Le site filtre actuellement les numéros, e-mails et coordonnées externes côté interface seulement. Une proposition SQL de déclencheur PostgreSQL est préparée dans `docs/supabase/messagerie-filtrage-serveur-proposition.sql` : elle conserve les policies RLS et le bucket privé `messages`, et bloque les textes interdits côté serveur. Elle n'a pas été exécutée ni testée sur une base de développement ou de production. La détection des coordonnées intégrées aux médias (OCR/transcription) n'est pas couverte ; la messagerie native reste à finaliser après revue et tests autorisés.
- Retour FedaPay vers l'application, sans jamais remplacer la confirmation du webhook.
- Configuration des liens profonds d'authentification dans Supabase et essais sur appareils Android et iOS.
- Test de la proposition SQL acheteur de lecture de son dossier et de dépôt de preuves dans un environnement de développement avant toute autorisation de production.
- Test de la proposition SQL de filtrage serveur de la messagerie dans un environnement de développement ; aucune exécution SQL de cette proposition n'a été faite.

La parité ne sera déclarée qu'après les contrôles fonctionnels, de sécurité, de permissions, de traduction et les essais sur appareils réels.

## Limites en attente d'audit
- Le retour FedaPay configuré côté serveur redirige actuellement vers la page acheteur du site web. Le retour direct vers l'application native nécessite une évolution serveur distincte et autorisée ; en attendant, l'utilisateur peut revenir manuellement dans l'application.
- Les parcours natifs de confirmation e-mail et de récupération de mot de passe sont préparés en PKCE avec retour `rocyinter://auth/callback?flow=confirmation` ou `rocyinter://auth/callback?flow=recovery`. Avant activation, ces deux URL doivent être ajoutées à la liste des redirections autorisées dans Supabase Auth. Cette configuration n’a pas été modifiée en production ; les liens doivent être testés sur un build Android et iOS.
- Les actions logistiques après déclaration d'expédition et la gestion vendeur des retours/annulations restent à auditer avant intégration. Le suivi acheteur des règlements est préparé en lecture seule, mais ne sera activé qu'après validation de la RPC sur un environnement de développement et autorisation distincte pour la production.

## Organisation
- app/ : navigation native Expo Router et écrans.
- src/lib/supabase.ts : client Supabase natif et polyfill URL.
- src/lib/auth.tsx : session native et contexte du compte.
- src/types/access.ts : rôles et instantané d'accès.

## Audit des dépendances
- Le contrôle CI bloque les vulnérabilités npm de sévérité élevée ou critique dans les dépendances de production.
- L'audit actuel signale trois alertes modérées liées à `minimatch` dans l'outillage de fingerprint Expo SDK 58 (`@expo/fingerprint`). L'équipe Expo conserve actuellement la branche 10.x pour des raisons de compatibilité d'API ; le correctif automatique proposé par npm forcerait une rétrogradation majeure d'Expo. Aucun override risqué ni rétrogradation n'a été appliqué ; les alertes modérées restent visibles et seront réévaluées avec une mise à jour Expo compatible.

## Règle de livraison
Développement sur feature/rocyinter-native-app. Aucun changement direct sur main, aucune fusion, publication sur les stores ou modification du site sans autorisation explicite.


- Quantité de commande : de 1 à 1 000 articles inclus, conformément à `rocy_acheteur_creer_commande`.


## Retour FedaPay dans l'application native

- Le checkout FedaPay est ouvert dans une session navigateur système superposée à l'application via `expo-web-browser` (`openAuthSessionAsync`).
- Le callback serveur préparé dans `supabase/functions/rocy-creer-paiement/index.ts` pointe vers `https://rocyinter.com/fedapay-retour.html`, qui renvoie ensuite vers le schéma natif `rocyinter://paiement-retour`.
- La route native `/paiement-retour` rouvre le détail de la commande et déclenche sa relecture depuis Supabase.
- Le paramètre de statut FedaPay n'est jamais utilisé comme preuve de paiement. Seuls le webhook FedaPay et l'état enregistré côté serveur font autorité.
- **Déploiements encore requis après tests** : publier `fedapay-retour.html` sur le site et déployer la nouvelle version de `rocy-creer-paiement`. Aucun de ces deux déploiements n'est effectué par cette branche.
- Essais obligatoires sur Android et iOS : paiement approuvé, annulé, utilisateur qui ferme le navigateur, retour sans réseau et retour après fermeture/réouverture de l'application.
