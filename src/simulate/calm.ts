// Les moments animés mais normaux : tout ce qu'une règle trop simple prendrait pour un raid.
import { chatter, DAY, HOUR, MINUTE, ordinaryName, SECOND, sentence, type Story } from "./world.js";

/** Arrivées qui affluent puis retombent. */
function influx(story: Story, at: number, count: number, fade: number, young: number, talk: number): void {
  const { random, server } = story;
  for (let i = 0; i < count; i++) {
    const t = at + random.wait(fade);
    const who = story.join(t, story.newcomer(t, young));
    if (random.chance(talk)) story.say(t + random.scale(5, 300) * SECOND, who, story.channel(), chatter(random, server.tongue));
  }
}

const crowd = (story: Story, max: number) =>
  Math.max(3, Math.round(Math.min(max, story.random.scale(5, Math.max(8, story.server.members * 0.05)))));

/** Des membres, parfois avec quelques nouveaux, écrivent en même temps. */
function chorus(story: Story, at: number, count: number, span: number, text: () => string, links = 0, fresh = 0.1): void {
  const { random } = story;
  const channel = story.channel();
  for (let i = 0; i < count; i++) {
    const t = at + random.next() * span;
    const who = random.chance(fresh) ? story.join(t - random.scale(5, 3600) * SECOND, story.newcomer(t)) : random.pick(story.server.regulars);
    story.say(t, who, channel, text(), 0, links);
  }
}

export const CALM_EVENTS: Record<string, (story: Story, at: number) => void> = {
  /** Annonce, partenariat, giveaway partagé ailleurs. */
  announcement(story, at) {
    const { random, server } = story;
    influx(story, at, crowd(story, 400), random.scale(0.3, 180) * MINUTE, Math.min(0.6, server.youngShare * random.between(0.7, 2)), random.between(0, 0.4));
  },
  /** Un message « venez, on commence » : tout le monde clique en même temps. */
  rush(story, at) {
    const { random, server } = story;
    influx(story, at, random.int(5, 40), random.scale(5, 90) * SECOND, server.youngShare, 0.2);
  },
  live(story, at) {
    const { random, server } = story;
    influx(story, at, crowd(story, 150), random.scale(0.2, 20) * MINUTE, server.youngShare, 0.2);
    const channel = story.channel();
    for (let t = at; t < at + 10 * MINUTE; t += random.wait(3 * SECOND)) {
      story.say(t, random.pick(server.regulars), channel, chatter(random, server.tongue));
    }
  },
  /** Des gens qui se connaissent créent leur compte pour venir : classe, club, collègues. */
  group(story, at) {
    const { random } = story;
    const count = random.int(6, 35);
    const span = random.scale(3, 60) * MINUTE;
    const fresh = random.between(0.2, 0.9);
    for (let i = 0; i < count; i++) {
      const t = at + random.next() * span;
      const who = story.newcomer(t, 0);
      if (random.chance(fresh)) {
        who.createdAt = t - random.scale(0.01, 2) * DAY;
        who.hasAvatar = random.chance(0.15);
      }
      story.join(t, who);
      if (random.chance(0.4)) story.say(t + random.scale(20, 600) * SECOND, who, 0, chatter(random, story.server.tongue));
    }
  },
  cheer(story, at) {
    const text = story.random.pick(["gg", "GG WP", "bien joué", "vamos", "let's go", "félicitations", "happy birthday", "joyeux anniversaire", "bonne année", "🔥🔥🔥"]);
    chorus(story, at, story.random.int(6, 80), story.random.scale(10, 240) * SECOND, () => (story.random.chance(0.8) ? text : chatter(story.random, story.server.tongue)));
  },
  copypasta(story, at) {
    const text = sentence(story.random, story.server.tongue, 10, 40);
    chorus(story, at, story.random.int(4, 25), story.random.scale(20, 900) * SECOND, () => text, 0, 0.05);
  },
  commands(story, at) {
    const { random } = story;
    const list = Array.from({ length: random.int(1, 4) }, () => `${random.pick(["!", "?", "/", "."])}${sentence(random, "en", 1, 3)}`);
    chorus(story, at, random.int(20, 200), random.scale(2, 40) * MINUTE, () => random.pick(list), 0, 0);
  },
  entries(story, at) {
    const text = story.random.pick(["je participe au giveaway", "i want to join the giveaway", "quiero participar en el sorteo", "présent pour l'événement"]);
    chorus(story, at, story.random.int(6, 100), story.random.scale(1, 60) * MINUTE, () => text, 0, story.random.between(0, 0.4));
  },
  /** Le même lien ou clip partagé par plusieurs. */
  sharing(story, at) {
    const { random, server } = story;
    const title = sentence(random, server.tongue, 3, 8);
    chorus(story, at, random.int(4, 15), random.scale(1, 20) * MINUTE, () => (random.chance(0.5) ? title : `${title} ${sentence(random, server.tongue, 1, 6)}`), 1);
  },
  /** Un tournoi : beaucoup de mentions entre joueurs. */
  tournament(story, at) {
    const { random, server } = story;
    const channel = story.channel();
    for (let t = at, i = random.int(20, 120); i > 0; i--, t += random.wait(5 * SECOND)) {
      story.say(t, random.pick(server.regulars), channel, sentence(random, server.tongue, 1, 6), random.int(0, 5));
    }
  },
};

/** L'ouverture d'un serveur : pas d'historique, tout le monde est nouveau. */
export function opening(story: Story, at: number): void {
  const { random, server } = story;
  server.members = random.int(2, 60);
  influx(story, at, random.int(15, 400), random.scale(0.2, 6) * HOUR, server.youngShare, 0.5);
}

export { ordinaryName };
