// Des scénarios aux modèles : choix des instants à apprendre, entraînement, seuils.
import { featuresOf, type Head, type Model } from "./detector.js";
import { CalmScores, networkScorer, replay } from "./measure.js";
import { type Network, predict, type Sample, train } from "./network.js";
import { calmMonth, FAMILIES, ordinary, Random, raidScenario, type Scenario } from "./simulate/index.js";
import type { Kind } from "./types.js";
import { within } from "./features.js";
import { MINUTE } from "./window.js";

export const KINDS = ["joins", "messages"] as const;
/** Fausses alertes tolérées par serveur et par mois, pour chaque sorte de raid. */
export const RAID_PER_MONTH = 0.25;
export const DOUBT_PER_MONTH = 1;

/** Des graines disjointes : rien de ce qui sert à mesurer n'est appris. */
export const SEEDS = { learn: 1_000_000, tune: 2_000_000, test: 3_000_000 } as const;
export type Part = keyof typeof SEEDS;

export function* calmMonths(part: Part, count: number): Generator<Scenario> {
  for (let i = 0; i < count; i++) yield calmMonth(SEEDS[part] + i);
}
export function* raids(part: Part, perFamily: number, families: readonly string[] = FAMILIES): Generator<Scenario> {
  for (const family of families) {
    const offset = (FAMILIES.indexOf(family) + 1) * 50_000;
    for (let i = 0; i < perFamily; i++) yield raidScenario(family, SEEDS[part] + offset + i);
  }
}

export interface Lesson extends Sample {
  kind: Kind;
  family: string;
}

const PER_RAID = 30;
const PER_MONTH = 250;

function draw<T>(random: Random, list: T[], count: number): T[] {
  for (let i = 0; i < Math.min(count, list.length); i++) {
    const j = random.int(i, list.length - 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list.slice(0, count);
}

/** Les instants d'un raid. Au début, quand un ou deux comptes seulement sont là, rien n'est appris. */
export function lessonsOfRaid(scenario: Scenario, random: Random): Lesson[] {
  const { members } = scenario.raid!;
  const found: Lesson[] = [];
  const plain = ordinary(scenario.events, members);
  replay(scenario.events, (window, kind) => {
    const now = window.lastAt;
    let y: 0 | 1 | null;
    if (kind === "joins") {
      const raiders = window.joins.filter((j) => members.has(j.id));
      y = raiders.length === 0 ? 0 : raiders.length >= 6 || within(raiders, now, 10 * MINUTE).length >= 4 ? 1 : null;
      if (y === 1 && (plain || scenario.family === "humans")) y = null;
    } else {
      const writers = new Set(within(window.messages, now, MINUTE).filter((m) => members.has(m.author)).map((m) => m.author));
      y = writers.size >= 3 ? 1 : window.messages.some((m) => members.has(m.author)) ? null : 0;
    }
    if (y !== null) found.push({ x: featuresOf(window, kind), y, weight: 1, kind, family: scenario.family });
  });
  return KINDS.flatMap((kind) => [
    ...draw(random, found.filter((l) => l.kind === kind && l.y === 1), PER_RAID),
    ...draw(random, found.filter((l) => l.kind === kind && l.y === 0), 6),
  ]);
}

/** Les instants d'un mois calme : quelques-uns au hasard, surtout ceux que `hard` juge difficiles. */
export function lessonsOfMonth(scenario: Scenario, random: Random, hard?: Model): Lesson[] {
  const found: Record<Kind, { x: number[]; rank: number }[]> = { joins: [], messages: [] };
  let turn = 0;
  replay(scenario.events, (window, kind) => {
    // Les messages sont nombreux et se suivent : un sur quatre suffit.
    if (kind === "messages" && turn++ % 4 !== 0) return;
    const x = featuresOf(window, kind);
    // Sans modèle encore : l'activité au-dessus du rythme habituel.
    const rank = hard ? predict(hard[kind].network, x) : kind === "joins" ? x[4]! : x[7]! + x[4]!;
    found[kind].push({ x, rank });
  });
  return KINDS.flatMap((kind) => {
    const list = found[kind].sort((a, b) => b.rank - a.rank);
    // Pas seulement le pire moment : un instant sur trois parmi les 3 × PER_MONTH / 2 plus durs.
    const top = draw(random, list.slice(0, (PER_MONTH * 3) / 2), PER_MONTH / 2);
    const rest = draw(random, list.slice((PER_MONTH * 3) / 2), PER_MONTH / 2);
    return [...top, ...rest].map(({ x }) => ({ x, y: 0 as const, weight: 1, kind, family: "calm" }));
  });
}

/** Les deux classes pèsent autant, quel que soit leur nombre. */
function balance(lessons: Lesson[]): Lesson[] {
  const positive = lessons.filter((l) => l.y === 1).length;
  return lessons.map((l) => ({ ...l, weight: lessons.length / 2 / (l.y === 1 ? positive : lessons.length - positive) }));
}

export function fit(lessons: readonly Lesson[], options: { without?: string; seed?: number; hidden?: number[]; epochs?: number } = {}): Record<Kind, Network> {
  const { without, seed = 7, ...rest } = options;
  const learn = (kind: Kind) => {
    const random = new Random(seed);
    return train(balance(lessons.filter((l) => l.kind === kind && l.family !== without)), random.next, rest);
  };
  return { joins: learn("joins"), messages: learn("messages") };
}

/** Règle les seuils sur des mois calmes jamais appris. */
export function tune(networks: Record<Kind, Network>, months: Iterable<Scenario>): Model {
  const scorers = KINDS.map((kind) => networkScorer(kind, kind, networks[kind]));
  const calm = new CalmScores(scorers);
  for (const month of months) calm.add(month);
  const head = (i: number): Head => ({
    network: networks[KINDS[i]!],
    raid: calm.threshold(scorers[i]!, RAID_PER_MONTH),
    doubt: calm.threshold(scorers[i]!, DOUBT_PER_MONTH),
  });
  return { joins: head(0), messages: head(1) };
}
