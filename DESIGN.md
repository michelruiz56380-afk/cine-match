# CinéMatch — DESIGN.md

Direction artistique validée le 5 décembre 2026. Maquette de référence : application cinéma premium, mobile-first, sans catalogue interminable.

## Identité
- Logo : clap de cinéma simplifié avec triangle lecture, tracé or champagne ; mot-symbole Ciné en ivoire, Match en or. Signature : LE CINÉMA À TON GOÛT. Créer en SVG, pas d'image raster nécessaire.
- Fond #101114 ; accent #D6B476 ; texte #F4F1EB ; surfaces #252831 ; secondaire #B5B1AC ; bordures #33343A. Typographie Manrope, fallback system-ui. Respecter WCAG AA et focus visible.
- Coins 12–20 px ; grille d'espacement 4/8/12/16/24/32 px ; zones tactiles minimum 44 px ; affiches ratio 2:3. Pas de publicité ni effets envahissants.
- Barre basse fixe avec safe-area iOS : Ce soir (maison), À voir (marque-page), Films vus (historique), Mes goûts (profil). Icônes Lucide. Onglet actif or.

## Écran Ce soir
En-tête logo + avatar initiale. Sur-titre TA SÉANCE PRIVÉE. Titre « On regarde quoi ce soir ? » Sous-titre « Moins de recherche. Plus de cinéma. » Trois sélecteurs de plateformes Netflix, Prime Video, Disney+, état actif explicite. Bouton micro circulaire or (69 px, anneau 88 px) centré, libellé « Parle-moi de ton envie ». Champ texte et bouton envoyer. Suggestions courtes : Une histoire vraie ; Une grande aventure ; Un polar prenant ; Me laisser surprendre. La dictée clavier reste disponible si la reconnaissance vocale navigateur échoue ; aucun faux micro actif.

## Conversation et résultats
Écran accessible depuis accueil ; retour et titre « Ta séance du soir ». Bulle utilisateur, réponse concise, maximum trois cartes verticales (premier choix signalé discrètement). Affiche, titre français, année, durée, genre, acteurs, réalisateur, synopsis, justification, plateformes incluses, statut audio et date de vérification. Fiche détaillée possible sans quitter l'application. Actions : À voir, Déjà vu (puis note), Pas intéressé, Je ne sais plus. Bouton Autres propositions. Aucun lien direct obligatoire. Toute action doit modifier réellement l'état, pas simplement changer d'écran. Prévoir chargement, erreur, aucun résultat.

## À voir
Liste verticale avec affiche, titre, durée, plateforme (dernière vérification), retrait de la liste et déclaration vu. État vide explicite. Les films enregistrés restent éligibles aux recommandations.

## Films vus
Grille de deux colonnes sur mobile, affiche, titre et appréciation. Recherche simple, correction de statut et note, suppression. Ne pas mélanger les refus non vus et les films vus.

## Mes goûts
Titre « Ton ADN cinéma », résumé textuel modifiable et quelques affinités qualitatives. Pas de pourcentages pseudo-scientifiques. Bouton « Affiner mes goûts » ouvrant la conversation d'apprentissage (distincte de la sélection du soir). Préférences plateformes, statut audio strict/tolérant, sauvegarde facultative, attribution TMDB/JustWatch et paramètres personnels accessibles ici.

## Responsive et tests
Priorité iPhone portrait, largeur 320–430 px, puis bureau avec colonne centrale lisible. Vérifier safe-area, navigation clavier, contraste, zoom, textes longs, affiches absentes et persistance. PWA installable si possible, sans mise en cache des secrets ni promesse de fonctionnement hors ligne pour les catalogues. Les contenus de démonstration doivent être identifiés et séparés des résultats réels.
