import { sameDayShare } from "../features.js";
import { GuildWindow } from "../window.js";
import { CALM_EVENTS, opening } from "./calm.js";
import { RAIDS } from "./raids.js";
import { Random } from "./random.js";
import { DAY, HOUR, server, type SimEvent, START, Story } from "./world.js";

export type { SimEvent } from "./world.js";
export { Random } from "./random.js";

export interface Scenario {
  family: string;
  events: SimEvent[];
  /** Durée simulée, en jours. */
  days: number;
  /** Présent : un raid, ses comptes et son premier événement. */
  raid?: { start: number; members: ReadonlySet<string> };
}

/**
 * Des comptes d'âges, de noms et d'avatars ordinaires : leurs arrivées ne se distinguent pas d'une
 * annonce. L'évaluation les compte comme ratés, mais les apprendre rendrait suspect tout afflux.
 */
export function ordinary(events: readonly SimEvent[], members: ReadonlySet<string>): boolean {
  const joins = events.filter((e) => e.type === "join" && members.has(e.id));
  if (joins.length === 0) return false;
  const window = new GuildWindow(joins[0]!.at);
  for (const e of joins) if (e.type === "join") window.join(e);
  const share = (test: (j: (typeof window.joins)[number]) => boolean) => window.joins.filter(test).length / window.joins.length;
  return sameDayShare(window.joins) < 0.4 && share((j) => j.similar) < 0.3 && share((j) => !j.hasAvatar) < 0.6 && share((j) => j.at - j.createdAt < 30 * DAY) < 0.5;
}

/** Un moment animé normal, seul : pour mesurer combien de fois il est pris pour un raid. */
export function calmEvent(name: string, seed: number): Scenario {
  const random = new Random(seed);
  const at = START + random.between(1, 2) * DAY;
  const story = new Story(random, server(random, START));
  story.daily(START, at + HOUR);
  const before = new Set(story.events);
  CALM_EVENTS[name]!(story, at);
  const mine = story.events.filter((e) => !before.has(e));
  return { family: name, events: story.done(), days: 2, raid: { start: Math.min(...mine.map((e) => e.at)), members: new Set(mine.map((e) => (e.type === "join" ? e.id : e.authorId))) } };
}

export const CALM_NAMES = Object.keys(CALM_EVENTS);
export const FAMILIES = Object.keys(RAIDS);

/** Un mois d'un serveur sans raid, avec ses moments animés. */
export function calmMonth(seed: number, days = 30): Scenario {
  const random = new Random(seed);
  const story = new Story(random, server(random, START));
  const end = START + days * DAY;
  if (random.chance(0.1)) opening(story, START);
  story.daily(START, end);
  const names = Object.keys(CALM_EVENTS);
  for (let at = START + random.wait(3 * DAY); at < end; at += random.wait(3 * DAY)) {
    CALM_EVENTS[random.pick(names)]!(story, at);
  }
  return { family: "calm", events: story.done(), days };
}

/** Un ou deux jours de vie ordinaire, puis un raid. Une fois sur cinq, le bot vient de redémarrer. */
export function raidScenario(family: string, seed: number): Scenario {
  const random = new Random(seed);
  const at = START + random.between(1, 2) * DAY;
  const story = new Story(random, server(random, START));
  const from = random.chance(0.2) ? at - random.scale(0.02, 1) * HOUR : START;
  story.daily(from, at + HOUR);
  const members = new Set(RAIDS[family]!(story, at).map((who) => who.id));
  const events = story.done();
  const start = events.find((e) => members.has(e.type === "join" ? e.id : e.authorId))!.at;
  return { family, events, days: (events.at(-1)!.at - from) / DAY, raid: { start, members } };
}
