# CinéMatch

Conseiller cinéma personnel. Claude apprend les goûts de Michel par des séries de tests (des films réels à noter d’un geste), puis, le soir, cherche dans tout le catalogue de ses abonnements (Netflix, Prime Video, Disney+ en France) jusqu’à trois films, en allant volontairement au-delà des nouveautés.

## Architecture

- `src/` : application React (Vite). Quatre onglets : Ce soir, À voir, Films vus, Mes goûts. L’écran « Affiner mes goûts » mène l’étalonnage.
- `server/agent.ts` : agent Claude (API Messages, outils TMDB). Il ne peut afficher que des films renvoyés par TMDB. `recommend_films` revérifie côté serveur que chaque film est inclus dans un abonnement en France (`results.FR.flatrate`), jamais en location ni sur une chaîne Prime payante.
- `server/tmdb.ts` : accès TMDB v3 (jeton en lecture, côté serveur uniquement).
- `server/store.ts` : profil et conversations dans Netlify Blobs, donc partagés entre Mac et iPhone.
- `server/seed.ts` : liste de films de départ du cahier des charges, importée au premier lancement.
- `netlify/functions/api.ts` : une seule fonction pour `/api/*`, protégée par mot de passe (cookie signé, 30 jours).

Les fonctions Netlify synchrones s’arrêtent vers 10 s. L’agent avance donc par étapes de 8,5 s au maximum, et le navigateur relance tant que le tour n’est pas fini.

## Variables d’environnement (Netlify > Site configuration > Environment variables)

| Variable | Rôle |
| --- | --- |
| `TMDB_ACCESS_TOKEN` | Jeton d’accès en lecture TMDB (API v4 Read Access Token) |
| `CINEMATCH_ACCESS_SECRET` | Mot de passe de l’app, au moins 24 caractères |
| `ANTHROPIC_API_KEY` | Clé API créée sur console.anthropic.com (facturée à part de l’abonnement Claude) |
| `ANTHROPIC_MODEL` | Facultatif, `claude-sonnet-5-5` par défaut |
| `CINEMATCH_MONTHLY_BUDGET` | Facultatif, plafond mensuel estimé en dollars (5 par défaut) |

Aucune clé dans le dépôt ni dans le navigateur. Régler aussi une limite de dépense dans la console Anthropic : le plafond de l’app reste une estimation.

## Développement

```sh
npm ci
npm test
npm run build
npm run dev   # lit TMDB_ACCESS_TOKEN et ANTHROPIC_API_KEY depuis un fichier .env local (ignoré par Git)
```

En local, le profil est gardé en mémoire et la connexion n’est pas demandée.

## Limites connues

- TMDB indique une disponibilité déclarée en France, datée. Elle ne garantit pas l’accès à un forfait précis.
- L’audio français n’est jamais confirmé automatiquement : « à vérifier » par défaut, confirmable film par film.
- La reconnaissance vocale dépend du navigateur (Safari iOS la fournit) ; sinon la dictée du clavier fonctionne.
