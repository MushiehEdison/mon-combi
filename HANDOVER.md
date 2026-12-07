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

**GitHub Actions — web** : `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_MAPTILER_KEY`. La clé anon est publique par nature et doit rester restreinte par RLS; elle n’est jamais une clé service-role.

**GitHub Actions — APK** : `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

**Supabase Edge Functions** : `ORS_API_KEY`, `CRON_SECRET`, `EXPO_PUSH_WEBHOOK_SECRET`, `PAYMENT_WEBHOOK_SECRET`; Supabase fournit `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` dans l’environnement serveur. La clé service-role ne doit jamais être ajoutée à l’application ou à ses variables `EXPO_PUBLIC_*`.

**Exploitation** : conserver les numéros destinataires Mobile Money hors du code; fournir et faire tourner `payment_manual_mtn_number` et `payment_manual_orange_number` dans la table `config`. Programmer le webhook de notifications, le cron d’expiration/purge et la fonction d’annulation des trajets non remplis.

## Procédure de transfert

1. Inviter le représentant du client et vérifier qu’il peut accéder à chaque console et à la facturation.
2. Créer ou faire tourner les clés dans le compte du client; les saisir directement dans GitHub/Supabase/EAS, jamais dans le dépôt.
3. Vérifier les notifications, SMS, itinéraires, migrations et builds sur un environnement de test appartenant au client.
4. Révoquer les anciens membres et credentials temporaires; confirmer la sauvegarde des clés de signature et la procédure de récupération.
5. Faire approuver par le client la politique de confidentialité, les conditions, les seuils de throttling et le processus manuel de suppression de compte.
