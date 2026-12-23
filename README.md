# raid-detector

Reconnaît un raid sur un serveur Discord : une vague de comptes qui arrivent, ou des comptes qui spamment ensemble. Le modèle pèse moins de 2 Ko et répond en moins d'une milliseconde, dans le processus du bot : pas de serveur, pas d'API, aucune dépendance.

> **À savoir avant de s'en servir.** Le modèle n'a appris que sur des serveurs **simulés** et n'a jamais été mesuré sur un vrai raid. Sers-t'en pour alerter un modérateur, pas pour bannir. Ses mesures et ses limites sont dans [docs/modele.md](docs/modele.md).

## Utilisation

Il faut Node.js 22 ou plus récent. Copie le lien du fichier `.tgz` de la [dernière version](https://github.com/Slownover/raid-detector/releases), puis :

```sh
pnpm add <lien du fichier .tgz>
```

```ts
import { createDetector } from "raid-detector";

// Une seule fois : il garde en mémoire l'activité récente de chaque serveur
const detector = createDetector();

client.on("guildMemberAdd", (member) => {
  const verdict = detector.join(member.guild.id, {
    id: member.id,
    at: Date.now(),
    accountCreatedAt: member.user.createdTimestamp,
    name: member.user.username,
    hasAvatar: member.user.avatar !== null,
    memberCount: member.guild.memberCount,
  });
  if (verdict.level === "raid") alertStaff(verdict.reasons, verdict.members);
});

client.on("messageCreate", (message) => {
  if (!message.inGuild() || message.author.bot) return;
  const verdict = detector.message(message.guildId, {
    authorId: message.author.id,
    channelId: message.channelId,
    at: message.createdTimestamp,
    joinedAt: message.member?.joinedTimestamp ?? null,
    text: message.content,
    mentions: message.mentions.users.size + message.mentions.roles.size + Number(message.mentions.everyone),
    links: message.content.match(/https?:\/\//g)?.length ?? 0,
    memberCount: message.guild.memberCount,
  });
  // null : déjà un calcul dans cette seconde
  if (verdict?.level === "raid") alertStaff(verdict.reasons, verdict.members);
});
```

Le verdict revient à chaque événement tant que le raid dure : limite toi-même tes alertes, par exemple à une toutes les dix minutes par serveur.

| Réponse | Sens |
|---|---|
| `level` | `raid`, `doubt` (à montrer sans agir) ou `calm` |
| `kind` | `joins` ou `messages` |
| `score` | De 0 à 1 |
| `reasons` | Ce qui saute aux yeux : `many-joins`, `young-accounts`, `no-avatar`, `similar-names`, `same-creation-day`, `copied-text`, `many-channels`, `mentions`, `links`, `newcomers`. Peut être vide |
| `members` | Comptes probablement concernés, 50 au plus. Des innocents peuvent s'y trouver |

`createDetector({ maxGuilds })` limite le nombre de serveurs suivis (5 000 par défaut) ; le plus silencieux est oublié en premier. `detector.forget(guildId)` oublie un serveur.

## Vie privée

Les noms et les textes sont réduits à une empreinte de seize nombres dès leur arrivée, puis oubliés. Le module garde en mémoire une heure d'arrivées et dix minutes de messages, n'écrit rien sur le disque et n'envoie rien.

## Travailler sur le projet

```sh
pnpm install
pnpm test
pnpm train      # simule, entraîne et règle les seuils : environ 5 minutes
pnpm evaluate   # compare aux règles simples : environ 5 minutes, après pnpm train
```

- [Le modèle](docs/modele.md) : fonctionnement, mesures, limites
- [Les données](docs/donnees.md) : le simulateur et les scénarios écrits à la main

## Licence

[Apache 2.0](LICENSE).
