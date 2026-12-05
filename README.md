# CinéMatch

Prototype personnel de recommandation de films inclus dans Netflix, Prime Video ou Disney+ en France. Le moteur utilise des filtres déterministes. Le profil, les confirmations audio et les listes restent dans le navigateur courant.

## Lancer le prototype

Avec Node.js 24 et npm, depuis le dépôt :

```sh
npm ci
npm test
npm run build
NODE_USE_ENV_PROXY=1 npm run dev
```

Ouvrir l’adresse affichée par Vite. Ajouter `?demo` pour ouvrir le mode fictif avec un profil séparé. Pour le catalogue réel, renseigner `TMDB_ACCESS_TOKEN` dans les secrets Cloud ou dans un fichier local `.env` ignoré par Git. Utiliser uniquement le jeton d’accès en lecture. Les affiches nécessitent un accès navigateur à `image.tmdb.org`.

Au premier accès, CinéMatch invite à parler librement de plusieurs goûts et films dans la même réponse, puis rassemble les préférences dans Mes goûts. Le bouton micro utilise la reconnaissance vocale fournie par le navigateur, et les questions peuvent être lues en français. Si le navigateur ne propose pas le micro, utiliser la dictée du clavier ou la saisie texte. Le profil est consultable dans Mes goûts et nourrit le classement du soir. Le moteur reconnaît des formulations courantes de genre, de durée et d’histoire vraie. Les goûts saisis influencent la sélection par genre. Le filtre audio strict s’appuie sur les confirmations utilisateur par film et plateforme. Les informations de disponibilité proviennent de TMDB et JustWatch et sont revérifiées pour chaque recommandation.

## Vérification TMDB

```sh
NODE_USE_ENV_PROXY=1 npm run preflight:tmdb
```

Si le jeton est dans `.env`, utiliser `node --env-file=.env scripts/tmdb-preflight.mjs`.

## Déploiement privé Netlify

Déployer après autorisation et vérification de la protection du site par le mécanisme d’accès retenu sur Netlify. Configurer les secrets de fonctions `TMDB_ACCESS_TOKEN` et `CINEMATCH_ACCESS_SECRET` (au moins 24 caractères aléatoires). Ouvrir l’accueil en HTTPS et saisir le secret comme mot de passe. L’option « Se souvenir de moi pendant 30 jours » enregistre un cookie de session signé propre au navigateur. Les routes API actives en production vérifient l’accès et limitent les appels. Le serveur Vite de développement sert au test local uniquement.

Restent à vérifier sur l’hébergement choisi : protection du site statique, quota et contrôle d’accès hors développement. Les essais Safari sur iPhone et l’évaluation sur dix soirées nécessitent un appareil et les abonnements réels.

## Agent conversationnel

Pour activer l’interprétation du profil par le modèle, renseigner `GEMINI_API_KEY` et `GEMINI_MODEL` dans les variables serveur de production. Vérifier dans Google AI Studio que le modèle sélectionné est accessible avec un quota gratuit et que le projet ne possède pas de facturation activée. La transcription de la conversation et le profil courant sont envoyés à Gemini lorsque le modèle est connecté. La démonstration utilise des règles locales. En production, une erreur du modèle conserve le message à renvoyer et laisse le profil existant intact. Le navigateur gère le micro et la lecture vocale dans les deux modes.
