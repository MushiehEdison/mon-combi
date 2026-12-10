# Mon Combi — handover des accès

Le client doit posséder les comptes, projets, moyens de paiement et moyens de récupération ci-dessous. Ne jamais transmettre de secret dans Git, une issue publique ou un message non sécurisé. Pour chaque transfert, inviter le client comme propriétaire, faire tourner les secrets, puis révoquer les anciens accès.

| Compte / service | Éléments à transférer | Étapes de transfert et vérification |
|---|---|---|
| Supabase | Organisation, projet, facturation, `PROJECT_REF`, URL et clés | Ajouter le client comme owner de l’organisation; vérifier la facturation, les sauvegardes, les domaines Auth, les utilisateurs, les buckets et les politiques; transférer le projet si nécessaire. Faire tourner les clés serveur et les secrets des fonctions après transfert. |
| MapTiler | Compte, clé publique `EXPO_PUBLIC_MAPTILER_KEY` | Créer une clé dédiée à Mon Combi, restreindre domaines et API, placer sa valeur dans GitHub Actions et les environnements de build; révoquer les clés temporaires. |
| OpenRouteService | Compte et `ORS_API_KEY` | Créer une clé API dédiée, définir le quota et la facturation, enregistrer la clé comme secret Supabase Edge Functions; tester les itinéraires puis révoquer l’ancienne clé. |
| SMS / OTP | Compte du fournisseur relié à Supabase Auth (par exemple Twilio), expéditeur, facturation et modèles | Transférer la propriété et le numéro/expéditeur; remplacer les identifiants dans Supabase Auth; désactiver le numéro de test OTP; régler la limite SMS et le délai OTP à 60 secondes; effectuer un test réel. |
| Expo / EAS / push | Organisation Expo, projet et `projectId`, identifiants Android FCM, identifiants Apple/APNs, `EXPO_PUSH_WEBHOOK_SECRET` | Ajouter le client en owner de l’organisation et du projet; transférer ou recréer les credentials push; enregistrer `projectId` dans la configuration EAS; faire tourner le secret du webhook Supabase et vérifier les notifications sur appareils réels. |
| Paiements | Numéros Mobile Money opérés par l’équipe, accès du prestataire retenu, portail de règlement, `PAYMENT_WEBHOOK_SECRET` | Vérifier les propriétaires et la récupération des comptes; ajouter `payment_manual_mtn_number` et `payment_manual_orange_number` à la config Supabase; en mode manuel, définir qui rapproche les transferts et appelle `mark_payment_paid`; un agrégateur nécessite une intégration et une recette séparées. |
| GitHub | Organisation, dépôt `MushiehEdison/mon-combi`, branche `main`, Actions et secrets | Transférer le dépôt à l’organisation du client ou attribuer le client comme owner; configurer la protection de `main`, les environnements et les secrets; définir Pages comme source GitHub Actions; conserver les journaux sans valeurs secrètes. |
| Signature Android / Google Play | Keystore de publication, mots de passe, alias, compte Play Console | Transférer le keystore par coffre-fort chiffré, confirmer une sauvegarde de récupération hors ligne, ajouter le client comme admin Play Console et vérifier l’application `com.moncombi.app`. Ne jamais régénérer le keystore d’une application déjà publiée sans plan de migration Play. |
| Apple Developer / App Store Connect | Organisation Apple, équipe, certificats, profils, identifiants APNs | Transférer la propriété de l’équipe, ajouter le client comme Account Holder/Admin, vérifier le bundle `com.moncombi.app`, les contrats et la facturation; transférer ou renouveler les credentials de signature et push. |
| Domaine / DNS | Registrar, compte DNS, certificat et éventuel domaine personnalisé | Transférer la propriété et la récupération; conserver le domaine GitHub Pages par défaut jusqu’à validation; configurer DNS/CNAME, HTTPS et les URL Auth/redirect Supabase puis tester les liens profonds et l’OTP. |

## Secrets à définir par environnement

**GitHub Actions — tous les workflows** : `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_MAPTILER_KEY`. La clé anon est publique par nature et doit rester restreinte par RLS; elle n’est jamais une clé service-role.

**GitHub Actions — OTA** : `EXPO_TOKEN`.

**GitHub Actions — APK** : `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

**GitHub Actions — cible publique facultative** : `RELEASES_REPO` (`owner/repo`) et `RELEASES_TOKEN`. Si ces deux secrets sont présents, le site et les APK sont publiés dans cette cible; sinon, ils restent dans le dépôt courant. Aucun repository variable GitHub n’est requis.

**GitHub Actions — seuil de version facultatif** : la variable de dépôt `AUTO_SET_MIN_APP_VERSION` est désactivée par défaut. Pour activer la mise à jour automatique de `min_app_version` et `apk_download_url` après chaque APK natif, définir cette variable à `true` et ajouter le secret d’environnement `SUPABASE_SERVICE_ROLE_KEY`. Le workflow réutilise `EXPO_PUBLIC_SUPABASE_URL`; la clé service-role reste uniquement dans l’environnement GitHub Actions.

**GitHub Actions — déploiement Supabase manuel** : secrets d’environnement `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` et `SUPABASE_PROJECT_REF`, nécessaires au workflow `supabase-deploy`.

**Supabase Edge Functions** : `ORS_API_KEY`, `CRON_SECRET`, `EXPO_PUSH_WEBHOOK_SECRET`, `PAYMENT_WEBHOOK_SECRET`; Supabase fournit `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` dans l’environnement serveur. La clé service-role ne doit jamais être ajoutée à l’application ou à ses variables `EXPO_PUBLIC_*`.

**Exploitation** : conserver les numéros destinataires Mobile Money hors du code; fournir et faire tourner `payment_manual_mtn_number` et `payment_manual_orange_number` dans la table `config`. Programmer le webhook de notifications, le cron d’expiration/purge et la fonction d’annulation des trajets non remplis.

## Mises à jour

- L’APK contient un bundle JavaScript intégré qui fonctionne dès l’installation. À chaque lancement, Expo Updates vérifie le canal `production` et attend jusqu’à 4 secondes une mise à jour compatible; l’écran natif de démarrage avec le logo reste visible pendant cette attente.
- Si le téléchargement dépasse ces 4 secondes, l’application démarre avec le bundle déjà en cache ou celui intégré à l’APK. Un téléchargement tardif est appliqué immédiatement uniquement sur l’accueil/splash, les écrans d’introduction, le choix du rôle ou l’authentification lorsqu’aucune donnée utilisateur n’est en cours de saisie. Ailleurs, l’application attend un retour au premier plan après au moins 10 secondes en arrière-plan, ou le prochain démarrage à froid; elle ne se recharge jamais pendant un trajet, un paiement, une validation de code d’embarquement ou un formulaire non enregistré.
- Les changements JavaScript et ressources sont publiés en OTA sur `production` après la réussite de CI pour le même commit. Le runtime Expo Updates est `expo.version` (`appVersion`).
- Toute modification native (module natif, permission ou configuration native, SDK Expo) exige une nouvelle version dans `app.json` et un nouvel APK. Les anciens APK ont un runtime différent et ne reçoivent pas les OTA de la nouvelle version. Le nouvel APK est généré depuis le `main` le plus récent, afin d’inclure son bundle embarqué actuel.
- Le bouton **Rechercher une mise à jour** reste disponible dans Réglages; la version installée est affichée dans À propos. L’écran bloquant de mise à jour minimale utilise `min_app_version` et `apk_download_url`.

## Comment publier

| Changement | Action | Workflows exécutés |
|---|---|---|
| JavaScript ou ressources | Pousser sur `main`. | `CI`, puis publication OTA `production` et déploiement web après réussite de CI. `android-apk` vérifie le changement de version et ne compile pas si `app.json` n’a pas changé. |
| Natif | Incrémenter `expo.version` dans `app.json`, puis pousser sur `main`. Le contrôle CI exige ce changement. | `CI`, construction/vérification de l’APK signé et création automatique du tag `v<VERSION>`, puis OTA et web après réussite de CI. Chaque APK est construit depuis le `main` le plus récent. |
| Base de données / Edge Functions | Ajouter les migrations/fonctions au dépôt, puis lancer **Actions → Supabase deploy** en mode `dry-run`; choisir `apply` explicitement pour appliquer les migrations et éventuellement déployer les fonctions sélectionnées. | `CI`, puis OTA et web après réussite de CI; `supabase-deploy` uniquement sur déclenchement manuel. Aucune migration n’est poussée automatiquement en production. |

Le déploiement Supabase exécute toujours d’abord `db push --dry-run` et inscrit les migrations en attente dans le résumé du job. Les Edge Functions ne sont déployées qu’en mode `apply` et si leurs noms sont fournis dans le champ facultatif séparé par des virgules. CI vérifie aussi qu’aucun numéro de version de migration n’est dupliqué.

Par défaut, le seuil minimal d’application n’est pas écrit automatiquement. Après chaque nouvelle version native, remplacer `<VERSION>` dans cette seule ligne SQL et l’exécuter dans le SQL Editor Supabase. Si `AUTO_SET_MIN_APP_VERSION=true` est activé avec le secret de service-role, le workflow APK met ces deux valeurs à jour après publication :

```sql
insert into public.config (key,value) values ('min_app_version',to_jsonb('<VERSION>'::text)),('apk_download_url',to_jsonb('https://github.com/MushiehEdison/mon-combi/releases/latest/download/mon-combi.apk'::text)) on conflict (key) do update set value=excluded.value,updated_at=now();
```

Le lien stable `releases/latest/download/mon-combi.apk` désigne toujours l’APK de la dernière release. Si `RELEASES_REPO` est configuré, remplacer `MushiehEdison/mon-combi` par cette cible dans la ligne SQL.

## Dossiers conducteurs et services

La migration additive `supabase/migrations/20261207180000_driver_management.sql` ajoute l’année du véhicule, la limite de places configurable, les préférences de service synchronisées, les décisions de vérification et leur journal d’audit. Elle restaure aussi la lecture publique des photos de véhicule; les documents conducteurs restent dans le bucket privé et leurs aperçus utilisent des URL signées temporaires. Examiner et appliquer les migrations à distance uniquement avec le workflow manuel **Actions → Supabase deploy** décrit dans « Comment publier ».

Cette livraison ne modifie aucune Edge Function; aucun déploiement de fonction n’est nécessaire. Les contrôles d’approbation/refus et les notifications de vérification sont exécutés côté base de données.

## Opérations admin

Utiliser le SQL Editor Supabase avec un compte administrateur de projet ou les scripts de développement liés. Remplacer les valeurs d’exemple avant exécution; ne jamais confirmer un transfert Mobile Money qui n’a pas été vérifié.

**Modifier les numéros Mobile Money et les tarifs** :

```sql
insert into public.config (key, value) values
  ('payment_manual_mtn_number', to_jsonb('+2376XXXXXXXX'::text)),
  ('payment_manual_orange_number', to_jsonb('+2376YYYYYYYY'::text)),
  ('price_per_seat_pro', to_jsonb(7000)),
  ('partage_price_min', to_jsonb(5000)),
  ('partage_price_max', to_jsonb(7000)),
  ('commission_rate', to_jsonb(0.10))
on conflict (key) do update
set value = excluded.value, updated_at = now();
```

**Approuver un conducteur et ses documents** (exécuter après vérification humaine; adapter l’identifiant du réviseur) :

```sql
update public.profiles set is_driver = true, updated_at = now()
where id = 'UUID_DU_CONDUCTEUR'::uuid;

update public.driver_profiles
set verification_status = 'valide', rejection_reason = null, is_online = false, updated_at = now()
where user_id = 'UUID_DU_CONDUCTEUR'::uuid;

update public.documents
set status = 'valide', reviewed_by = 'UUID_DU_REVISEUR'::uuid,
    reviewed_at = now(), rejection_reason = null, updated_at = now()
where driver_id = 'UUID_DU_CONDUCTEUR'::uuid;
```

Le script détaillé [approve_driver.sql](./supabase/dev/approve_driver.sql) contient également des exemples de refus.

**Confirmer un paiement** uniquement après rapprochement de la preuve :

```sql
select public.mark_payment_paid('UUID_DU_PAIEMENT_EN_ATTENTE'::uuid);
```

Voir [mark_paid.sql](./supabase/dev/mark_paid.sql) et [payments.sql](./supabase/dev/payments.sql) pour les prérequis, versements et cas de remboursement manuel.

**Publier les trajets de démonstration** sur un projet de test avec un conducteur et un véhicule existants : utiliser [demo_trips.sql](./supabase/dev/demo_trips.sql), en remplaçant `driver_user_id`. Ne pas ajouter de trajets de démonstration au seed de production.

**Rendre un compte administrateur** (uniquement depuis le SQL Editor de confiance) :

```sql
update public.profiles set is_admin = true, updated_at = now()
where id = 'UUID_DU_COMPTE'::uuid;
```

**Vérifier et planifier le backend** : lancer le rapport en lecture seule [verify_backend.sql](./supabase/dev/verify_backend.sql). Si les migrations n’ont pas planifié les tâches faute de `pg_cron`, activer l’extension puis exécuter [schedule_jobs.sql](./supabase/dev/schedule_jobs.sql).

## Webhook de notifications Supabase

Dans le tableau de bord Supabase, ouvrir **Database → Webhooks → Create a new webhook** :

1. Nommer le webhook `mon-combi-push-notification` et choisir la table `public.notifications`.
2. Sélectionner l’événement **Insert** uniquement.
3. Choisir une requête HTTP `POST` avec l’URL `https://<PROJECT_REF>.supabase.co/functions/v1/push-notification`.
4. Ajouter l’en-tête `Authorization` avec la valeur `Bearer <EXPO_PUSH_WEBHOOK_SECRET>` (prendre la valeur depuis le coffre de secrets Supabase, ne pas la coller dans Git).
5. Enregistrer et créer une notification de test. Dans les journaux Edge Functions, une mauvaise clé produit `HTTP 401`; une livraison réussie produit `HTTP 200`. Les journaux n’incluent ni le secret ni les données personnelles.

La fonction est appelée par le webhook avec son propre secret, donc `verify_jwt = false` reste nécessaire; le contrôle `Authorization` est fait dans la fonction.

## Notifications push Android

Pour activer l’envoi Android avec FCM V1 :

1. Dans Firebase Console, ouvrez le projet Mon Combi. Dans **Project settings → Service accounts**, choisissez **Generate new private key** et téléchargez le fichier JSON. Cette clé est secrète : ne la commitez jamais.
2. Depuis la racine du dépôt, lancez `npx eas-cli@latest credentials`. Choisissez **Android → production → Google Service Account → Manage your Google Service Account Key for Push Notifications (FCM V1) → Set up a Google Service Account Key for Push Notifications (FCM V1) → Upload a new service account key**, puis sélectionnez le JSON téléchargé.
3. Dans **Project settings → General** de Firebase, téléchargez `google-services.json` pour l’application Android `com.moncombi.app`. Placez-le à la racine du dépôt et configurez `expo.android.googleServicesFile` dans `app.json` avec `./google-services.json`. Ce fichier contient des identifiants publics Firebase; la clé de compte de service, elle, ne doit pas être ajoutée au dépôt.
4. Après l’ajout de la configuration Firebase, augmentez `expo.version` d’un patch et poussez le changement sur `main`. Après CI, le workflow Android construit et publie automatiquement l’APK signé depuis le `main` le plus récent.

Cette étape exige un nouveau build natif; les utilisateurs doivent installer ce nouvel APK avant que les push Android puissent fonctionner. Le client crée déjà le canal Android `default` avant la demande de permission et affiche les notifications reçues au premier plan. La demande système est précédée d’une explication dans l’écran Notifications. Les jetons sont enregistrés par appareil, actualisés par le listener Expo et supprimés à la déconnexion.

La migration additive `supabase/migrations/20261210110000_notifications_ratings_completion.sql` ajoute les préférences serveur, les événements de rappel et les RPC d’évaluation/avis. Examiner les migrations avec le mode `dry-run` du workflow manuel **Actions → Supabase deploy**; choisir `apply` explicitement et ajouter `push-notification` dans le champ des fonctions si son déploiement est nécessaire.

## Procédure de transfert

1. Inviter le représentant du client et vérifier qu’il peut accéder à chaque console et à la facturation.
2. Créer ou faire tourner les clés dans le compte du client; les saisir directement dans GitHub/Supabase/EAS, jamais dans le dépôt.
3. Vérifier les notifications, SMS, itinéraires, migrations et builds sur un environnement de test appartenant au client.
4. Révoquer les anciens membres et credentials temporaires; confirmer la sauvegarde des clés de signature et la procédure de récupération.
5. Faire approuver par le client la politique de confidentialité, les conditions, les seuils de throttling et le processus manuel de suppression de compte.

## Retirer le mode test

Avant le lancement, supprimer le bypass de développement et ses call sites marqués `DEV-BYPASS: remove before launch`. Le module central et son garde-fou sont dans `src/dev/auth-bypass.tsx`, `src/dev/auth-bypass-guard.ts` et `src/dev/auth-bypass-guard.test.ts`. Retirer également les adaptations de session/navigation dans `src/providers/SessionProvider.tsx`, `src/app/_layout.tsx`, `src/app/auth/login.tsx`, `src/app/auth/signup.tsx` et `src/components/AccountSettings.tsx`.

Retirer les branches de données et d'actions de démonstration dans `src/features/passenger/data.ts`, `src/features/passenger/requests.ts`, `src/features/driver/data.ts`, `src/features/driver/TripOperations.tsx`, `src/features/payments/data.ts`, `src/features/notifications/data.ts`, `src/components/RatingPrompt.tsx`, `src/services/getRoute.ts`, `src/services/live-tracking.ts` et `src/services/push-notifications.ts`. Retirer aussi les call sites des écrans `src/app/passenger/point.tsx`, `src/app/request/[id].tsx`, `src/app/request-report.tsx`, `src/app/payment/[id].tsx`, `src/app/payment/receipt/[id].tsx`, `src/app/driver/index.tsx`, `src/app/driver/services.tsx`, `src/app/driver/vehicle.tsx` et `src/app/driver/documents.tsx`.

Enfin, supprimer `scripts/check-no-dev-bypass.mjs`, son étape dans `.github/workflows/ci.yml` et la ligne de développement dans `.env.example`. Ne jamais activer `EXPO_PUBLIC_DEV_BYPASS_AUTH` dans un environnement de production ou de prévisualisation.

Le routage ORS direct pour les sessions fictives est dans `src/dev/route-bypass.ts`, avec son call site `DEV-BYPASS` dans `src/services/getRoute.ts`. Supprimer les deux avant le lancement et retirer `EXPO_PUBLIC_DEV_ORS_KEY` de `.env.example`. Le fournisseur partagé `src/services/openrouteservice-provider.ts` reste nécessaire à la fonction Edge et ne doit pas être supprimé. Ne jamais définir la clé publique de développement dans un profil EAS preview/production, un fichier `.env.production` / `.env.preview` ou un workflow GitHub.
