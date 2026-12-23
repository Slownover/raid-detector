// Les raids inventés, par famille. Chaque famille tire ses paramètres dans des plages larges.
import type { Random } from "./random.js";
import { CALM_EVENTS } from "./calm.js";
import { chatter, DAY, MINUTE, ordinaryAge, ordinaryName, person, type Person, SECOND, sentence, type Story, word } from "./world.js";

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** Une façon de nommer les comptes d'un même lot. */
function namer(random: Random): () => string {
  const base = word(random);
  const letters = (n: number) => Array.from({ length: n }, () => random.pick([...LETTERS])).join("");
  return random.pick([
    () => `${base}${random.int(0, 9999)}`,
    () => `${base}_${letters(random.int(1, 3))}`,
    () => `${letters(random.int(5, 9))}${random.int(10, 99)}`,
    () => letters(random.int(6, 12)),
    () => ordinaryName(random),
    () => ordinaryName(random),
  ]);
}

/** Un lot de comptes : neufs, ou anciens créés par paquets. */
function batch(random: Random, count: number, at: number, old: boolean): Person[] {
  const name = namer(random);
  const avatar = old ? random.between(0.2, 1) : random.between(0, 0.5);
  const packs = Array.from({ length: random.int(1, 5) }, () => (old ? random.scale(60, 2500) : random.scale(0.05, 25)));
  const clustered = random.chance(old ? 0.65 : 0.8);
  return Array.from({ length: count }, () => {
    const who = person(random, at, 0, 1, name());
    const age = clustered ? random.pick(packs) + random.between(-0.4, 0.4) : old ? ordinaryAge(random, 0.05) : random.scale(0.05, 30);
    who.createdAt = at - Math.max(0.01, age) * DAY;
    who.hasAvatar = random.chance(avatar);
    return who;
  });
}

function wave(story: Story, at: number, people: Person[], span: number): void {
  const { random } = story;
  const steady = random.chance(0.5);
  people.forEach((who, i) => {
    story.join(at + (steady ? ((i + random.between(-0.3, 0.3)) * span) / people.length : random.next() * span), who);
  });
}

/** Une publicité, une menace, une arnaque : une phrase et ses variantes. */
function slogan(story: Story): string {
  return `${story.random.pick(["join", "free", "gratuit", "gratis", "@everyone", "venez", "look"])} ${sentence(story.random, story.server.tongue, 5, 18)}`;
}

function altered(random: Random, text: string, amount: number): string {
  const words = text.split(" ");
  for (let i = 0; i < words.length; i++) {
    if (!random.chance(amount)) continue;
    words[i] = random.pick([() => word(random), () => words[i]!.toUpperCase(), () => `${words[i]} ${random.pick(["!!", "👀", "..."])}`, () => "", () => words[i]!.replace("e", "3")])();
  }
  return words.join(" ");
}

function spam(
  story: Story, at: number, people: Person[],
  line: () => { text: string; mentions?: number; links?: number },
  { each = story.random.int(1, 12), pace = story.random.scale(0.4, 15) * SECOND, channels = story.random.int(1, 8) } = {},
): void {
  const { random, server } = story;
  const open = Array.from({ length: Math.min(channels, server.channels) }, () => story.channel());
  for (const who of people) {
    let t = Math.max(at, who.joinedAt) + random.next() * 20 * SECOND;
    for (let i = 0; i < each; i++) {
      const { text, mentions = 0, links = 0 } = line();
      story.say(t, who, random.pick(open), text, mentions, links);
      t += random.wait(pace);
    }
  }
}

/** Arrivés peu avant, sauf si `at` est leur arrivée. */
function planted(story: Story, at: number, count: number): Person[] {
  const { random } = story;
  const people = batch(random, count, at, random.chance(0.4));
  wave(story, at, people, random.scale(0.2, 30) * MINUTE);
  return people;
}

export const RAIDS: Record<string, (story: Story, at: number) => Person[]> = {
  fast(story, at) {
    const { random } = story;
    const people = batch(random, Math.round(random.scale(8, 250)), at, false);
    wave(story, at, people, random.scale(4, 240) * SECOND);
    return people;
  },
  slow(story, at) {
    const { random } = story;
    const people = batch(random, Math.round(random.scale(12, 120)), at, false);
    wave(story, at, people, random.scale(60, 300) * MINUTE);
    return people;
  },
  aged(story, at) {
    const { random } = story;
    const people = batch(random, Math.round(random.scale(8, 150)), at, true);
    wave(story, at, people, random.scale(0.2, 20) * MINUTE);
    return people;
  },
  /** Des humains venus d'ailleurs : seuls leurs messages les trahissent. */
  humans(story, at) {
    const { random, server } = story;
    const people = Array.from({ length: Math.round(random.scale(6, 80)) }, () => story.newcomer(at));
    wave(story, at, people, random.scale(1, 15) * MINUTE);
    const mentions = random.int(0, 8);
    const emoji = random.pick(["💀", "🤡", "🐸", "💩", "🖕"]);
    spam(story, at, people, () => random.chance(0.35)
      ? { text: emoji.repeat(random.int(3, 30)) }
      : { text: chatter(random, server.tongue), mentions: random.int(0, mentions) }, { pace: random.scale(2, 20) * SECOND });
    return people;
  },
  sleepers(story, at) {
    const { random } = story;
    const people = batch(random, random.int(4, 60), at, random.chance(0.5));
    for (const who of people) who.joinedAt = at - random.scale(0.5, 25) * DAY;
    const text = slogan(story);
    const links = random.int(0, 1);
    spam(story, at, people, () => ({ text, links, mentions: random.int(0, 1) }));
    return people;
  },
  copied(story, at) {
    const { random } = story;
    const people = planted(story, at, random.int(3, 60));
    const texts = Array.from({ length: random.int(1, 3) }, () => slogan(story));
    const links = random.int(0, 1);
    spam(story, at, people, () => ({ text: random.pick(texts), links }));
    return people;
  },
  altered(story, at) {
    const { random } = story;
    const people = planted(story, at, random.int(3, 60));
    const text = slogan(story);
    const amount = random.between(0.05, 0.4);
    const links = random.int(0, 1);
    spam(story, at, people, () => ({ text: altered(random, text, amount), links }));
    return people;
  },
  /** Mentions en masse, émojis, tous les salons à la fois. */
  flood(story, at) {
    const { random, server } = story;
    const people = planted(story, at, random.int(3, 40));
    const emoji = random.chance(0.5);
    const mentions = random.int(2, 20);
    spam(story, at, people, () => emoji
      ? { text: random.pick(["🔥", "💀", "😈", "🚨"]).repeat(random.int(5, 60)), mentions: random.chance(0.4) ? mentions : 0 }
      : { text: sentence(random, server.tongue, 0, 3), mentions }, { each: random.int(4, 20), pace: random.scale(0.3, 4) * SECOND, channels: random.int(3, 20) });
    return people;
  },
  hidden(story, at) {
    const { random } = story;
    CALM_EVENTS.announcement!(story, at - random.next() * 10 * MINUTE);
    const people = batch(random, Math.round(random.scale(8, 80)), at, random.chance(0.3));
    wave(story, at, people, random.scale(0.3, 30) * MINUTE);
    return people;
  },
};
