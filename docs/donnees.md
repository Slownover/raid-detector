# Les données

Il n'existe pas, à notre connaissance, de base publique de raids Discord. Et la [politique de Discord](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) interdit d'entraîner un modèle sur le contenu des messages reçus par son API sans son accord. Tout est donc inventé.

## Le simulateur

[src/simulate](../src/simulate) produit des événements, pas des mesures : ils passent par le même code que dans un bot.

- **Un serveur** a une taille, un rythme, des habitués, une langue (français, anglais ou espagnol), une part de comptes récents. Il vit au ralenti la nuit.
- **Des moments normaux** l'animent : annonce, ruée, live, classe, vœux, copypasta, commandes de bot, participations, lien partagé, tournoi.
- **Neuf familles de raids** : `fast`, `slow` (sur 1 à 5 heures), `aged` (comptes anciens), `humans` (personnes venues d'ailleurs), `sleepers` (comptes dormants), `copied`, `altered` (texte modifié), `flood` (mentions, émojis), `hidden` (dans une annonce).

Les plages se recouvrent exprès : des moments normaux ont des comptes neufs, des raids ont des comptes anciens. Un lot de comptes sans aucun trait commun n'est pas appris, car il rendrait suspecte toute arrivée rapide ; il compte quand même comme raté dans les mesures.

Trois séries de graines séparent ce qui est appris, ce qui règle les seuils et ce qui mesure.

## Les scénarios écrits à la main

Un modèle mesuré sur le simulateur qui l'a formé se surestime. Des scénarios sont donc écrits à la main, en JSON, sans une ligne de code du simulateur :

- `fixtures/scenarios` (16) : écrits **avant** le simulateur. Ils ont révélé un défaut, corrigé ensuite : le premier modèle prenait toute arrivée rapide pour un raid. Comme ils ont servi à corriger, ils ne sont plus une mesure neutre.
- `fixtures/final` (12) : le [jeu final](#le-jeu-final).

La même personne a écrit les scénarios et le simulateur : l'indépendance reste partielle.

### Le jeu final

Écrit avant cette correction, il n'a été ouvert qu'une fois les deux finalistes fixés, un réseau et le modèle linéaire ; tous deux y donnent les mêmes réponses. Le linéaire a été choisi ensuite, sans autre réglage. **Ne règle rien en le regardant** : après un changement guidé par lui, il faut en écrire un nouveau.
