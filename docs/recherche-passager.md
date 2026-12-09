# Recherche de trajets et itinéraires

## Démo locale

1. Configurez le projet Supabase local et lancez `npx supabase start`.
2. Appliquez les migrations avec `npx supabase db reset`.
3. Créez un conducteur de test avec un véhicule et utilisez son identifiant `profiles.id`. Le script exige un véhicule rattaché à ce conducteur.
4. Depuis la racine du dépôt, ajoutez quelques départs pour demain :

```sh
psql 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' \
  -v driver_user_id='UUID_DU_CONDUCTEUR' \
  -f supabase/dev/demo_trips.sql
```

Le script lit ses prix dans `public.config` (`price_per_seat_pro` et `partage_price_min`). Il est réservé au développement et n’est pas exécuté par `db reset`.

Pour tester l’itinéraire localement, créez `supabase/functions/.env` avec `ORS_API_KEY=<clé de test>`, puis démarrez la fonction :

```sh
npx supabase functions serve route --env-file supabase/functions/.env
```

La fonction reste protégée par JWT. Les appels sans session ne doivent pas réussir.

## Projet hébergé

Dans le tableau de bord Supabase, ouvrez les secrets des Edge Functions et ajoutez `ORS_API_KEY` avec la clé du fournisseur OpenRouteService. La clé n’est jamais incluse dans l’application. Vous pouvez aussi définir la variable depuis le CLI après connexion et association du dépôt au projet :

```sh
supabase login
supabase link --project-ref <référence-du-projet>
supabase secrets set ORS_API_KEY=<clé-fournisseur>
npx supabase functions deploy route --use-api
```

Après déploiement, vérifiez l’itinéraire hébergé avec `ROUTE_ACCESS_TOKEN=<jeton-utilisateur> node scripts/check-route.mjs`. Le script lit l’URL et la clé publiable dans le `.env` racine, envoie un itinéraire de Douala à Yaoundé avec un arrêt à Douala, puis n’affiche que le statut HTTP et les métriques du trajet. Il ne révèle ni la clé ni le jeton.

Pour exécuter le script des départs de démonstration sur un projet hébergé de test, utilisez `psql` avec l’URL de connexion de ce projet et le même `-v driver_user_id=...`. N’insérez pas ces trajets dans le projet de production.
