# Mon Combi

Application mobile Expo/React Native pour mettre en relation passagers et conducteurs entre Douala et Yaoundé. Interface utilisateur en français.

## Prérequis

- Node.js 22 et npm
- Expo CLI fourni par le projet (`npx expo ...`)
- Un projet Supabase avec migrations appliquées
- Une clé publique MapTiler pour les cartes et la recherche d’adresses

## Configuration locale

1. Installer les dépendances : `npm ci`
2. Copier `.env.example` vers `.env` et renseigner les valeurs publiques :
   - `EXPO_PUBLIC_SUPABASE_URL` : URL du projet Supabase.
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` : clé anon/publishable uniquement. Ne jamais utiliser la clé service-role dans l’application.
   - `EXPO_PUBLIC_MAPTILER_KEY` : clé client MapTiler restreinte aux domaines de l’application.
3. Démarrer l’application : `npx expo start`
4. Pour les modules natifs et les notifications, utiliser un development build plutôt qu’Expo Go.

## Commandes

```sh
npm ci
npx expo start
npx expo run:android
npx expo run:ios
npx expo start --web
npx tsc --noEmit
npm run lint
npm test
```

## Vérifier avant de pousser

Lancer `npm run lint` avant de pousser pour détecter les erreurs de code localement. `npm run ci:check` exécute aussi ce lint, puis vérifie la syntaxe et les clés dupliquées des workflows GitHub Actions, les parseurs CI, le contrôle de chemins web, TypeScript, les clés i18n et la hausse de version requise par les changements natifs. `npm run ci:lint` permet de vérifier uniquement les workflows.

Après un export web local, vérifier que les liens de scripts, styles, polices et images utilisent le préfixe du site :

```sh
EXPO_BASE_URL=/mon-combi npx expo export --platform web --output-dir dist
npm run check:web-export -- dist /mon-combi
```

Le contrôle accepte un dossier d’export différent et un autre préfixe en arguments. Il valide tous les fichiers HTML générés ainsi que `_expo`, `404.html` et `.nojekyll`; `ci:check` exécute aussi ce contrôle sur son petit export fixture sans construire l’application.

Le compte de démonstration OTP local est configuré dans `supabase/config.toml` et ne doit pas être activé en production. Les trajets de démonstration sont uniquement dans [`supabase/dev/demo_trips.sql`](./supabase/dev/demo_trips.sql), jamais dans les données initiales de production. Pour activer le mode test local, ajoutez `EXPO_PUBLIC_DEV_BYPASS_AUTH=true` à votre `.env`; ne définissez jamais cette variable pour la production ou la prévisualisation.

## Architecture

- `src/app/` contient les routes Expo Router; composants et logique partagée résident dans `src/components/`, `src/features/`, `src/hooks/` et `src/services/`.
- `src/providers/SessionProvider.tsx` gère la session et les rôles; React Query gère les données et le rafraîchissement.
- `src/features/map/` fournit les implémentations MapLibre natives et web.
- `src/i18n/fr.json` contient le texte visible; l’application est actuellement en français.
- `supabase/migrations/` est la source de vérité pour le schéma, les politiques RLS et la logique métier sensible. Les Edge Functions résident dans `supabase/functions/`.

## Supabase local et déploiement

Pour le développement local, démarrer Supabase CLI et appliquer les migrations :

```sh
supabase start
supabase db reset
```

Lier un projet de production et appliquer les nouvelles migrations après revue :

```sh
supabase login
supabase link --project-ref <PROJECT_REF>
supabase db push
```

Déployer les fonctions (les secrets sont définis séparément dans le gestionnaire Supabase, jamais dans Git) :

```sh
npx supabase functions deploy route --use-api
npx supabase functions deploy payment-session --use-api
npx supabase functions deploy payment_webhook --use-api
npx supabase functions deploy push-notification --use-api
npx supabase functions deploy cancel-unfilled-trips --use-api
```

Secrets côté fonctions : `ORS_API_KEY`, `CRON_SECRET`, `EXPO_PUSH_WEBHOOK_SECRET` et `PAYMENT_WEBHOOK_SECRET`. Supabase fournit aussi les secrets de service `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` aux fonctions. Configurer le webhook de notifications Supabase pour appeler `push-notification` avec `Authorization: Bearer <EXPO_PUSH_WEBHOOK_SECRET>`. Le fournisseur de paiement doit envoyer le webhook signé attendu par `payment_webhook`. Les numéros de paiement manuel `payment_manual_mtn_number` et `payment_manual_orange_number` sont des entrées de la table `config`.

Vérifier que `pg_cron` exécute les tâches planifiées (expiration des paiements et purge de localisation); configurer les tâches manuellement si l’extension n’est pas disponible. La fonction `cancel-unfilled-trips` exige `CRON_SECRET`.

Les Edge Functions reçoivent leurs clés serveur uniquement au déploiement. Le client mobile ne doit contenir que les variables publiques listées dans `.env.example`.

## Web et Android

Le workflow `.github/workflows/deploy-web.yml` exporte le site statique avec `experiments.baseUrl` dérivé du dépôt Pages (`/<nom-du-dépôt>`, sans slash final), puis vérifie les chemins de tous les liens d’assets avant publication sur GitHub Pages. L’artefact Pages est le dossier `dist` complet, incluant `_expo`, `404.html` pour les accès directs/rafraîchissements de routes et `.nojekyll`. Le workflow publie à chaque push vers `main` ou sur lancement manuel. Définir les secrets GitHub `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` et `EXPO_PUBLIC_MAPTILER_KEY`.

Le workflow `.github/workflows/android-apk.yml` génère le projet natif, signe l’APK release et crée/met à jour une GitHub Release sur un tag `v*` ou par lancement manuel. Configurer les secrets Android `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` et `ANDROID_KEY_PASSWORD`.

Les mises à jour JavaScript natives utilisent EAS Update. Configurer `EXPO_TOKEN` comme secret GitHub; le workflow publie sur le canal `production` après les vérifications, lors d’un changement de code ou d’assets. Les changements natifs exigent une hausse de `expo.version` dans `app.json` et un nouvel APK. Après l’ajout d’`expo-updates`, installer une nouvelle version native avant la première OTA.

Secrets GitHub Actions requis : `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_MAPTILER_KEY`, `EXPO_TOKEN`, `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` et `ANDROID_KEY_PASSWORD`. Les trois variables `EXPO_PUBLIC_*` sont nécessaires aux bundles web et OTA; les quatre secrets Android servent aux builds signés. Aucun GitHub Actions repository variable n’est requis.

Les secrets optionnels `RELEASES_REPO` (format `owner/repo`) et `RELEASES_TOKEN` déplacent le site et les téléchargements APK vers une autre cible publique. Pour le web, le workflow publie le dossier construit sur sa branche `gh-pages`; activez GitHub Pages sur cette branche dans le dépôt cible. Si l’un des deux secrets manque, le site et les releases restent dans le dépôt courant. La cible publique doit accorder au jeton le droit d’écrire le contenu et les releases.

EAS Build hébergé : `npx eas-cli@latest build --platform android --profile production`. Les profils `preview` et `production` fournissent les canaux correspondants; le profil `development` reste un development client.

## Test manuel de bout en bout

1. Créer deux comptes de test distincts par OTP : un passager et un conducteur.
2. En conducteur, terminer l’inscription, ajouter véhicule et documents, faire valider le profil, passer en ligne et autoriser la localisation. Publier un trajet futur.
3. En passager, rechercher le trajet, créer une demande et vérifier qu’elle apparaît dans Point et Historique.
4. En conducteur, accepter la demande. Vérifier la notification et l’état confirmé côté passager.
5. En passager, initier un paiement manuel; vérifier le montant FCFA, les instructions, l’expiration et la possibilité de réessayer. Faire confirmer le paiement par l’équipe via `mark_payment_paid`.
6. Vérifier le code à six chiffres et le QR dans Point, couper le réseau et confirmer que le code chargé reste disponible hors connexion. Présenter le code au conducteur et le valider.
7. Démarrer puis terminer le trajet; vérifier que le suivi conducteur s’arrête. Vérifier la réception des notifications, l’historique, le reçu et les gains du conducteur.
8. Soumettre une note et un commentaire de chaque côté; vérifier qu’une seconde note par paire est refusée. Vérifier la demande de suppression de compte, le mode sombre, les grands textes, les permissions refusées et les états hors connexion.
9. Exécuter `supabase/dev/access_checks.sql` avec des comptes de test passager, conducteur et admin; vérifier que les écritures directes de trajet échouent et que les RPC autorisés respectent les rôles.

## À revoir avant publication

- Les textes juridiques sont une base produit et doivent être validés par le client et son conseil juridique.
- Remplacer les illustrations/icônes placeholders par les visuels de marque approuvés.
- Les paiements sont en mode manuel; aucun remboursement ou paiement agrégateur n’est exécuté automatiquement.
- Les versions et numéros de build doivent être incrémentés avant chaque soumission aux stores.
