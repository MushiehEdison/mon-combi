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

**Supabase Edge Functions** : `ORS_API_KEY`, `CRON_SECRET`, `EXPO_PUSH_WEBHOOK_SECRET`, `PAYMENT_WEBHOOK_SECRET`; Supabase fournit `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` dans l’environnement serveur. La clé service-role ne doit jamais être ajoutée à l’application ou à ses variables `EXPO_PUBLIC_*`.

**Exploitation** : conserver les numéros destinataires Mobile Money hors du code; fournir et faire tourner `payment_manual_mtn_number` et `payment_manual_orange_number` dans la table `config`. Programmer le webhook de notifications, le cron d’expiration/purge et la fonction d’annulation des trajets non remplis.

## Publier une mise à jour

- Une correction de texte, d’écran ou de logique JavaScript peut être publiée en OTA avec `npx eas-cli@latest update --channel production --message "Description de la mise à jour"`. Le workflow OTA le fait après les contrôles sur `main`.
- Construire un nouvel APK après l’ajout ou la modification d’un module natif, d’une permission/configuration native ou lors d’une mise à niveau du SDK Expo. L’ajout initial de `expo-updates` nécessite aussi ce nouveau build avant toute OTA.
- Le runtime Expo Update suit `expo.version` (`appVersion`). Si un changement natif est nécessaire, augmenter cette version dans `app.json`; le contrôle CI bloque une modification native sans hausse. Le tag Android `vX.Y.Z` définit le nom de version du paquet et le runtime de l’APK.
- Pour imposer une version minimale, modifier la configuration après validation du nouveau binaire :

```sql
update public.config
set value = to_jsonb('1.1.0'::text), updated_at = now()
where key = 'min_app_version';
```

Le lien de téléchargement de l’APK se règle avec la clé `apk_download_url`. Si elle est vide, l’application ouvre la page GitHub Releases.

Après approbation des secrets et du projet EAS, lancer une première compilation native pour intégrer `expo-updates` :

```sh
npx eas-cli@latest build --platform android --profile production
```

Les versions natives publiées par le workflow Android doivent utiliser un tag `vX.Y.Z` égal à `expo.version` dans `app.json`. Le workflow vérifie cette égalité et compare le runtimeVersion de l’APK au runtimeVersion que l’OTA publie. Le profil `development` utilise un canal isolé et ne vérifie pas les OTA. Pour lancer un OTA manuellement après les contrôles :

```sh
npx eas-cli@latest update --channel production --message "Description de la mise à jour"
```

Déployer les nouvelles migrations puis les Edge Functions modifiées avec la CLI Supabase :

```sh
npx supabase db push
npx supabase functions deploy route --use-api
npx supabase functions deploy payment-session --use-api
npx supabase functions deploy payment_webhook --use-api
npx supabase functions deploy push-notification --use-api
npx supabase functions deploy cancel-unfilled-trips --use-api
```

## Dossiers conducteurs et services

La migration additive `supabase/migrations/20261207180000_driver_management.sql` ajoute l’année du véhicule, la limite de places configurable, les préférences de service synchronisées, les décisions de vérification et leur journal d’audit. Elle restaure aussi la lecture publique des photos de véhicule; les documents conducteurs restent dans le bucket privé et leurs aperçus utilisent des URL signées temporaires. Examiner puis appliquer cette migration à distance dans cet ordre :

```sh
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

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
4. Après l’ajout de la configuration Firebase, augmentez `expo.version` d’un patch puis construisez et distribuez un nouvel APK :

```sh
npx eas-cli@latest build --platform android --profile production
```

Cette étape exige un nouveau build natif; les utilisateurs doivent installer ce nouvel APK avant que les push Android puissent fonctionner. Le client crée déjà le canal Android `default` avant la demande de permission et affiche les notifications reçues au premier plan. La demande système est précédée d’une explication dans l’écran Notifications. Les jetons sont enregistrés par appareil, actualisés par le listener Expo et supprimés à la déconnexion.

La migration additive `supabase/migrations/20261210110000_notifications_ratings_completion.sql` ajoute les préférences serveur, les événements de rappel et les RPC d’évaluation/avis. Examiner puis appliquer les migrations à distance dans cet ordre :

```sh
npx supabase db push --remote --dry-run
npx supabase db push --remote
npx supabase functions deploy push-notification --use-api
```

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
