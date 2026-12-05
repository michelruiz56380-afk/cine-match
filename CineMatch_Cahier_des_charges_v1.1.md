# CinéMatch — Cahier des charges du POC

Version 1.1 — 5 décembre 2026 — Usage personnel non commercial

## 1. Mission

Permettre à Michel Ruiz de choisir un film en moins de 60 secondes, depuis son canapé, parmi Netflix, Prime Video et Disney+ en France. Le produit réduit le choix à trois propositions maximum, apprend des échanges et évite les films déjà vus ou refusés. Le POC sert à évaluer la pertinence des recommandations avant toute commercialisation.

## 2. Périmètre et priorités

- Application web mobile-first en français, utilisable sur iPhone et Mac, sans installation native.
- Conversation textuelle, puis dictée vocale si le navigateur la prend en charge ; saisie texte toujours disponible.
- Profil affinitaire évolutif, films vus, films à voir, refus et incertitudes.
- Catalogue TMDB pour la France, limité aux films inclus dans les abonnements sélectionnés (pas de location, d'achat ou de chaînes Prime supplémentaires).
- Fiche : affiche, titre français, titre original si utile, année, durée, acteurs principaux, réalisateur, synopsis sans spoiler, plateforme, motif de recommandation et statut de vérification audio.
- Aucun lien direct obligatoire, aucun SIMKL, compte Netflix, MCP, automatisation de navigateur, application TV, paiement ou multi-utilisateur.
- Ne pas implémenter de fonctionnalités supplémentaires avant validation du POC.

## 3. Expérience utilisateur

### Premier échange
L'assistant demande quels films ont marqué l'utilisateur, pourquoi, puis ses plateformes actives. Il propose des classiques variés, y compris hors catalogue courant pour apprendre les goûts. Préférer une question à la fois et commencer à recommander après quelques réponses ; l'apprentissage continue ensuite. Ne pas obliger à terminer un questionnaire.

Statuts indépendants : visionnage = vu / non vu / incertain / inconnu ; appréciation = adoré / aimé / neutre / pas aimé / inconnue ; intention = à voir / pas intéressé / aucune. Si l'utilisateur ne reconnaît pas un titre, donner l'année, les acteurs et le début du synopsis, sans spoiler, puis lui permettre de rester incertain. Ne jamais enregistrer un film comme vu sans confirmation. Un refus ne signifie pas que le film a été vu.

### Usage du soir
Exemple : « Une histoire vraie prenante, moins de deux heures, pas trop triste. » L'assistant utilise le profil et l'envie ponctuelle ; il ne repose pas les questions déjà résolues. Il peut demander une clarification courte si nécessaire, sinon propose 1 à 3 films. Un bouton « Autres propositions » exclut les titres déjà présentés pendant la session, sans les rejeter définitivement. Chaque fiche permet de déclarer vu, noter, enregistrer à voir, refuser ou indiquer un doute. Les films enregistrés à voir restent éligibles et peuvent être prioritaires. Si aucun résultat fiable ne correspond, l'assistant propose de relâcher une contrainte explicite plutôt que d'inventer une disponibilité.

### Navigation et design
Quatre sections : Ce soir, À voir, Films vus, Mes goûts. Ambiance cinéma, fond sombre, grandes affiches, typographie lisible, contraste accessible, boutons adaptés au pouce, pas de carrousel interminable. Sur l'accueil : plateformes actives, zone de conversation, bouton micro si disponible. Sur les résultats : trois cartes maximum avec actions rapides. Prévoir états chargement, erreur, aucun résultat, micro non autorisé. Nom CinéMatch provisoire. Direction artistique validée par Michel : appliquer le document DESIGN.md joint.

## 4. Données et disponibilité

API TMDB v3, jeton Bearer côté serveur. Utiliser `language=fr-FR`, `watch_region=FR`, `with_watch_monetization_types=flatrate` pour la découverte, avec les identifiants de fournisseurs résolus depuis `/watch/providers/movie?watch_region=FR`. Sélection des plateformes par l'utilisateur. Interroger les plateformes séparément si nécessaire pour éviter les ambiguïtés de filtres et fusionner par identifiant TMDB.

Endpoints : `/search/movie`, `/discover/movie`, `/movie/{id}`, `/movie/{id}/credits`, `/movie/{id}/keywords`, `/movie/{id}/watch/providers`, `/genre/movie/list`, `/configuration`. Vérifier individuellement la présence dans `results.FR.flatrate` pour chaque film final ; exclure offres rent/buy et chaînes tierces, même si elles portent le nom Amazon. Ne pas assimiler disponibilité sur une plateforme à disponibilité effective pour un abonnement particulier. Date de vérification visible. Rafraîchir à chaque sélection finale, cache court pour exploration (15 minutes proposé). Si API indisponible : signaler, ne pas annoncer un résultat comme vérifié.

**Limite structurante :** TMDB ne renseigne pas de manière fiable les pistes audio des offres de streaming. Le titre français et la langue originale ne prouvent pas le doublage français. Afficher « Audio français confirmé » seulement si source fiable ou confirmation explicite de l'utilisateur pour cette offre ; sinon « Audio français à vérifier ». Par défaut autoriser les résultats non confirmés avec avertissement visible, proposer un filtre strict qui peut produire zéro résultat. Faire valider ce compromis par Michel. Ne pas utiliser `with_original_language=fr` comme substitut au doublage. Les titres localisés manquants doivent être signalés.

Attributions TMDB et JustWatch visibles dans À propos et pour les données de disponibilité. Vérifier conditions en vigueur avant déploiement ; pas de diffusion commerciale sur la licence non commerciale.

## 5. Moteur affinitaire

Pipeline : (1) interpréter la demande en contraintes structurées ; (2) récupérer des candidats via TMDB, diversifier les requêtes (genres, mots-clés, périodes, popularité) ; (3) filtrer région, offre, durée si exigée, films vus/refusés ; (4) classer selon profil, humeur et intérêt antérieur ; (5) vérifier les métadonnées et plateformes finales ; (6) présenter trois films maximum avec justification fondée sur faits et préférences. L'IA ne doit jamais inventer un titre, un identifiant, une disponibilité ou une piste audio. Les sorties du modèle doivent respecter un schéma JSON validé et les identifiants doivent appartenir aux candidats fournis. En cas d'erreur IA, afficher une erreur ou une sélection déterministe explicitement signalée.

Le profil comprend genres, thèmes, périodes, style narratif, rythme, intensité, acteurs/réalisateurs et préférences négatives ; distinguer goûts durables et humeur du soir. Les inférences sont modifiables et ne sont pas des certitudes. Aucun score d'affinité présenté comme une probabilité statistique. Pondération initiale proposée : 50 % goûts durables, 35 % envie ponctuelle, 15 % diversité/curiosité ; à ajuster aux tests. Les contraintes strictes précèdent le score. Ne pas déduire une aversion globale d'un seul refus.

Profil initial de Michel (à importer après confirmation des correspondances TMDB) :
- Adorés : Les Affranchis, Training Day, Le Parrain, Gladiator, Alien, Bohemian Rhapsody, Le Mans 66, La Méthode Williams, Gangs of New York, Interstellar, Blood Diamond, Le Haut du panier, Apollo 13 : Mission survie.
- Aimés : The Irishman, Un homme d'exception, The Blind Side, Les Nageuses.
- À voir : Le Cercle des neiges, À l'Ouest rien de nouveau, Les Sept de Chicago, Insubmersible (Nyad), Le Blues de Ma Rainey, Maestro, Frankenstein (2025), La Bataille de l'Escaut, Rebel Ridge, Outlaw King, Les Deux Papes, Le Photographe de Mauthausen, The Killer (2023), Spaceman, The Dig.
- Pas intéressé : Le Garçon qui dompta le vent, The Highwaymen, The Last Kingdom : Sept rois doivent mourir.
- Non évalué : Le Roi (2019), les dix titres de la quatrième sélection. Les deux films sur De Gaulle cités par Michel restent à identifier précisément. Ne pas les marquer vus sous des titres supposés.
- Hypothèses : destins exceptionnels, immersion historique, compétition, mafia, science-fiction mature, compétence technique, transmission et survie. Confirmer et corriger progressivement.

## 6. Architecture proposée

React + TypeScript + Vite, Tailwind CSS, Netlify Functions TypeScript, dépôt GitHub privé. Architecture monolithique légère, pas de microservices. Hébergement Netlify après test local.

Pour le POC mono-utilisateur, stockage local versionné (IndexedDB ou localStorage) pour profil, films et préférences ; persistance sur le même navigateur et appareil seulement, pas de synchronisation Mac/iPhone. Prévoir export/import de sauvegarde facultatif des données CinéMatch (jamais obligatoire pour l'usage courant). Une base distante et une authentification multi-appareils ne seront ajoutées que si ce manque gêne les tests. Les fonctions distantes doivent néanmoins être protégées : accès personnel authentifié, contrôle serveur des requêtes, limitation du débit et plafond d'usage. Ne pas exposer les clés dans VITE_*, le bundle, Git, ni le stockage navigateur.

Variables serveur : `TMDB_ACCESS_TOKEN`, `OPENAI_API_KEY` (si moteur OpenAI retenu), `OPENAI_MODEL`, secret d'accès personnel. `.env.example` sans valeurs sensibles. Modèle IA configurable, privilégier un modèle économique avec sortie structurée ; aucun nom de modèle imposé avant vérification des tarifs. Utiliser au départ la dictée du clavier iPhone ou une API navigateur si compatible, sans promettre un dialogue vocal temps réel. Pas d'API audio payante obligatoire. Pour tester sans coût IA, prévoir un mode déterministe (filtres + scores + réponses simples), clairement distingué de l'agent IA.

Routes indicatives : POST `/api/chat` (message + profil pertinent + contexte, réponse structurée et mises à jour proposées), POST `/api/recommend` (contraintes + profil, résultats vérifiés), GET `/api/movies/search`, GET `/api/providers`. Valider les entrées, limiter taille et nombre de candidats, traiter erreurs 401/429/5xx, timeouts et doublons. Ne pas transmettre au modèle de données inutiles. Ne jamais traiter les synopsis externes comme des instructions.

Schéma minimal : `MovieRef {tmdbId,title,year}`, `MovieFeedback {tmdbId,watched,rating,intent,comment,updatedAt}`, `Profile {preferences,providers,region,language,version}`, `Recommendation {tmdbId,providers,checkedAt,audioStatus,reason}`, `Session {excludedIds,request}`. Identifiant unique TMDB pour éviter doublons et collisions de titres. Prévoir modification et suppression des données personnelles.

## 7. Budget et limites

Objectif : zéro abonnement supplémentaire aux données cinéma. TMDB : usage personnel non commercial sous conditions, clé à obtenir ; pas de garantie de couverture exhaustive. Netlify : utiliser le quota inclus si disponible ; contrôler consommation et paramètres du compte. IA : l'API OpenAI est distincte de l'abonnement ChatGPT ; les appels peuvent être facturés. Ne pas activer de service payant ni d'achat automatique sans accord. Proposer plafond applicatif de 5 € pour l'ensemble du premier mois de test IA, à confirmer ; suivre consommation, limiter tokens, appels et sessions, interrompre les appels lorsque le seuil configuré est atteint (estimation conservatrice). Ne pas présenter ce plafond comme une garantie de facturation fournisseur. Coût réel à mesurer après choix du modèle et du nombre d'appels. Mode déterministe et développement local utilisables sans consommation IA. Pas de licence commerciale, API audio, ou base cloud payante dans le POC.

## 8. Plan de réalisation et critères d'acceptation

1. Préflight : clé TMDB, test des trois fournisseurs français et de la disponibilité de 15 titres, contrôle de l'audio non vérifiable, attributions et quotas. Arrêt si blocage majeur.
2. Socle : projet, composants mobiles, navigation, persistance, recherche et fiches TMDB, mode déterministe ; tests unitaires.
3. Agent : conversation d'apprentissage, extraction des contraintes, notation persistante, sélection de trois films, mode IA facultatif, sécurité et budget.
4. Design : appliquer DESIGN.md, direction artistique validée ; ajuster ergonomie iPhone.
5. Déploiement privé : tests locaux, GitHub privé, Netlify, variables serveur et accès protégé. Ne pas déployer publiquement ni activer la facturation sans accord.
6. Essai personnel sur 10 soirées : mesurer délai de décision, pertinence et erreurs de disponibilité.

Critères :
- Au plus trois recommandations par demande ; aucun film marqué vu ou refusé dans les nouvelles propositions, sauf demande explicite.
- Aucun achat/location proposé comme inclus ; validation France et flatrate pour 100 % des résultats affichés en disponibilité vérifiée.
- Pas de statut audio affirmatif sans preuve ; tester mode strict et tolérant.
- Évaluations et préférences conservées après rechargement sur le même navigateur ; corrections et suppression possibles.
- Une demande de synopsis pour un titre incertain ne marque pas le film comme vu.
- Contraintes de durée et d'abonnements respectées ; zéro doublon par ID ; gestion propre des erreurs et des résultats insuffisants.
- Aucun secret dans le code client ; contrôle d'accès et limites d'usage testés.
- Sur iPhone : navigation sans défilement horizontal, zones tactiles confortables, saisie texte et dictée si disponible.
- Cibles d'essai (non garanties) : médiane de choix ≤ 60 secondes ; au moins un film jugé pertinent sur 8 soirées sur 10 ; aucun faux positif audio annoncé ; journal des problèmes catalogue et des coûts. Décision de poursuivre uniquement après retour de Michel.

## 9. Consignes à Codex

Lire ce document avant tout changement. Produire d'abord un plan de mise en œuvre et une liste des décisions restant à valider (audio, stockage local, budget IA). Utiliser le dépôt GitHub déjà créé ; ne pas créer un second dépôt. Lire DESIGN.md. Implémenter par petits lots, avec tests et README décrivant lancement local, configuration, limites et déploiement. Fournir des données fictives uniquement en mode démonstration explicitement identifié. Ne jamais inventer de résultat API ni remplacer une fonctionnalité manquante par un faux bouton. Ne pas installer de service payant, créer de compte externe, publier ou déployer sans autorisation. Aucune clé secrète dans les commits. Livrer un bilan des tests réellement exécutés et des blocages restants.

## 10. Références techniques

- TMDB Discover : https://developer.themoviedb.org/reference/discover-movie
- TMDB API : https://developer.themoviedb.org/docs/getting-started
- TMDB fournisseurs : https://developer.themoviedb.org/reference/movie-watch-providers
- Netlify variables serveur : https://docs.netlify.com/build/functions/environment-variables/
- Netlify tarification : https://www.netlify.com/pricing/
- OpenAI tarifs API : https://openai.com/api/pricing/

Les liens sont des références de développement ; la clé TMDB, les tarifs effectifs du modèle IA, la couverture et les pistes audio restent à tester avant validation technique. Le dépôt GitHub a été créé par Michel ; son contenu n’a pas été inspecté. Aucun déploiement ni développement n’a été exécuté à ce stade.
