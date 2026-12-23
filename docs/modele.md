# Le modèle

## Fonctionnement

1. **Mémoire** : pour chaque serveur, les arrivées de la dernière heure, les messages des dix dernières minutes, et le rythme habituel sur deux jours environ.
2. **Mesures** : 26 nombres pour les arrivées, 24 pour les messages. Débit par rapport à l'habitude, âge des comptes, comptes créés le même jour, noms proches, textes presque identiques entre auteurs différents, salons touchés, mentions, part de nouveaux. La liste est dans [src/features.ts](../src/features.ts).
3. **Score** : une somme pondérée de ces mesures, ramenée entre 0 et 1 (régression logistique). Un modèle par sorte de raid.
4. **Verdict** : deux seuils, `raid` et `doubt`. Avec moins de 8 arrivées en une heure, ou moins de 3 auteurs en dix minutes, la réponse est toujours `calm`.

Deux textes se ressemblent si la moitié environ de leurs morceaux de trois lettres sont communs (MinHash). Un message légèrement modifié reste donc reconnu.

## Mesures

**Tout vient de serveurs simulés ou de scénarios inventés.** Ces chiffres comparent des méthodes entre elles. Ils ne prédisent pas le résultat sur un vrai serveur, qui sera sans doute moins bon.

Mesures de décembre 2026 : 100 mois de serveurs calmes et 60 raids par famille, jamais appris. Les seuils visent une demi-fausse alerte par serveur et par mois, sauf la première règle, qui a un seuil fixe.

| | 10 arrivées en 1 min | Meilleures règles | **Modèle livré (linéaire)** | Réseau |
|---|---|---|---|---|
| Fausses alertes par serveur et par mois | 1,53 | 0,65 | 0,62 | 0,85 |
| Raids vus | 46 % | 44 % | 90 % | 93 % |
| Raids vus, famille jamais apprise | – | – | 87 % | 87 % |
| Scénarios écrits à la main, jeu final : raids vus sur 6 | 1 | 0 | 4 | 4 |
| Scénarios écrits à la main, jeu final : fausses alertes sur 6 | 1 | 0 | 0 | 0 |

Les « meilleures règles » sont choisies parmi 24 : arrivées ou auteurs comptés sur une durée, avec ou sans condition sur l'âge des comptes ou la copie de texte.

### Ce que ces chiffres disent

- **Apprendre à combiner les indices vaut bien mieux que compter.** C'est l'essentiel du gain.
- **Un réseau de neurones n'est pas nettement meilleur que le modèle linéaire**, qui est donc celui livré. Avec huit neurones cachés, le réseau voit un peu plus de raids connus, autant de raids inconnus, et donne un peu plus de fausses alertes. À résultat égal, le plus simple s'explique mieux.
- **Un plus gros réseau est moins bon.** Avec 32 puis 16 neurones, il prenait deux fois plus de moments normaux pour des raids qu'avec 8, sur les données de réglage : il apprenait le simulateur.

### Moments normaux pris pour un raid

| Moment | 10 arrivées en 1 min | Modèle linéaire | Réseau |
|---|---|---|---|
| Annonce | 27 % | 0 % | 12 % |
| Ruée de quelques secondes | 85 % | 0 % | 2 % |
| Début d'un live | 42 % | 0 % | 8 % |
| Classe ou club qui crée ses comptes ensemble | 15 % | 17 % | 7 % |
| Participations à un giveaway | 0 % | 2 % | 10 % |
| Même lien partagé par plusieurs | 0 % | 13 % | 8 % |

## Limites

- **Des comptes achetés, variés et crédibles** ne se distinguent pas d'une annonce. Le module les rate ; un simple compteur d'arrivées les voit. Garde le tien.
- **Trois ou quatre comptes** qui postent des phrases différentes avec un lien passent au travers.
- **Un raid caché dans une vraie annonce** est raté environ quatre fois sur dix dans le simulateur, et dans le scénario écrit à la main.
- **Une classe entière** qui crée ses comptes le même jour ressemble à un raid : fausse alerte environ une fois sur six dans le simulateur. Un même lien partagé par plusieurs membres aussi, une fois sur huit.
- Après un redémarrage, le rythme habituel du serveur est inconnu.
- Un raid commence à être vu vers 8 comptes : les premiers sont déjà entrés.

## Entraînement

`pnpm train` simule, choisit les instants à apprendre (au second tour, surtout les moments calmes que le modèle juge difficiles), entraîne, puis règle les seuils sur des mois jamais appris. Le nouveau modèle ne remplace l'ancien que s'il ne voit pas nettement moins de raids ; `pnpm train --force` passe outre. La même graine donne le même modèle.

`pnpm evaluate` refait les tableaux ci-dessus. L'option `--final` ajoute le jeu final : voir [Les données](donnees.md#le-jeu-final).
