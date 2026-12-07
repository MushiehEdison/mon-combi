# Connexion par téléphone (développement)

## Variables locales

Copiez `.env.example` vers `.env.local`, puis renseignez uniquement l’URL du projet Supabase et sa clé **anon**. N’ajoutez jamais une clé `service_role` à l’application. Redémarrez Expo après toute modification des variables `EXPO_PUBLIC_*`.

## Supabase local

Le fichier `supabase/config.toml` contient un numéro fictif réservé aux tests locaux : `+237600000000`, code fixe `123456`. La configuration de test évite l’envoi d’un SMS pour ce numéro. N’utilisez pas ce code sur un projet de production.

Commandes depuis la racine du dépôt :

```sh
npx supabase start
npx supabase db reset
npx expo start
```

Pour tester sur Android avec les modules natifs du projet :

```sh
npx expo run:android
```

## Projet Supabase hébergé de test

Dans le tableau de bord du projet de test, ouvrez **Authentication → Sign In / Providers → Phone**. Activez l’authentification par téléphone et configurez un fournisseur SMS (par exemple Twilio) avec les identifiants de test du fournisseur. Réglez l’expiration des codes et les limites d’envoi selon votre environnement.

Dans **Phone → Test Phone Numbers**, ajoutez un numéro de test camerounais au format `+237` suivi de 9 chiffres commençant par 6, ainsi que son code fixe à 6 chiffres. Supabase renvoie ce code sans envoyer de SMS pour ce numéro. Utilisez des numéros réservés aux tests et ne copiez pas ces codes dans les écrans ou les journaux de l’application.
