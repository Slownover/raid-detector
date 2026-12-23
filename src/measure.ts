// Rejoue des scénarios comme le ferait le bot, et compte ce qui intéresse un modérateur : les
// fausses alertes par serveur et par mois, les raids vus, et le nombre d'événements avant l'alerte.
import { enough, featuresOf, type Head } from "./detector.js";
import { predict } from "./network.js";
import type { Rule } from "./baseline.js";
import type { Scenario, SimEvent } from "./simulate/index.js";
import type { Kind } from "./types.js";
import { GuildWindow, MINUTE, SECOND } from "./window.js";

export interface Scorer {
  name: string;
  kind: Kind;
  score(window: GuildWindow, features: () => number[]): number;
}

export const networkScorer = (name: string, kind: Kind, network: Head["network"]): Scorer => ({
  name, kind, score: (_, features) => predict(network, features()),
});
export const ruleScorer = (rule: Rule): Scorer => ({ name: rule.name, kind: rule.kind, score: rule.score });

/** Appelle `judge` à chaque instant où le bot jugerait. */
export function replay(events: readonly SimEvent[], judge: (window: GuildWindow, kind: Kind, event: SimEvent) => void): void {
  const window = new GuildWindow(events[0]?.at ?? 0);
  let judgedAt = Number.NEGATIVE_INFINITY;
  for (const event of events) {
    if (event.type === "join") window.join(event);
    else {
      window.message(event);
      if (event.at - judgedAt < SECOND) continue;
      judgedAt = event.at;
    }
    const kind = event.type === "join" ? "joins" : "messages";
    if (enough(window, kind)) judge(window, kind, event);
  }
}

/** Le plus haut score de chaque tranche de dix minutes ; une alerte au plus par tranche, comme dans le bot. */
type Peaks = Map<number, number>;
const SLICE = 10 * MINUTE;

export class CalmScores {
  months = 0;
  readonly #peaks = new Map<Scorer, Peaks[]>();
  constructor(readonly scorers: readonly Scorer[]) {
    for (const s of scorers) this.#peaks.set(s, []);
  }
  add(scenario: Scenario): void {
    this.months += scenario.days / 30;
    const mine = new Map(this.scorers.map((s) => [s, new Map() as Peaks]));
    replay(scenario.events, (window, kind) => {
      let x: number[] | undefined;
      const slice = Math.floor(window.lastAt / SLICE);
      for (const s of this.scorers) {
        if (s.kind !== kind) continue;
        const score = s.score(window, () => (x ??= featuresOf(window, kind)));
        const peaks = mine.get(s)!;
        if (score > 0.01 && score > (peaks.get(slice) ?? 0)) peaks.set(slice, score);
      }
    });
    for (const [s, peaks] of mine) this.#peaks.get(s)!.push(peaks);
  }
  /** Fausses alertes : une suite de tranches au-dessus du seuil n'en fait qu'une. */
  alarms(scorer: Scorer, threshold: number): number {
    let count = 0;
    for (const peaks of this.#peaks.get(scorer)!) {
      for (const [slice, score] of peaks) {
        if (score >= threshold && !((peaks.get(slice - 1) ?? 0) >= threshold)) count++;
      }
    }
    return count;
  }
  /** Le plus petit seuil qui respecte `perMonth` fausses alertes par serveur et par mois. */
  threshold(scorer: Scorer, perMonth: number): number {
    const budget = perMonth * this.months;
    const values = [...new Set(this.#peaks.get(scorer)!.flatMap((p) => [...p.values()]))].sort((a, b) => b - a);
    let chosen = values[0] === undefined ? 0.5 : values[0] + 1e-6;
    for (let low = 0, high = values.length - 1; low <= high; ) {
      const middle = (low + high) >> 1;
      if (this.alarms(scorer, values[middle]!) <= budget) {
        chosen = values[middle]!;
        low = middle + 1;
      } else high = middle - 1;
    }
    return chosen;
  }
}

export interface Sight {
  /** Comptes et messages du raid passés avant l'alerte. */
  accounts: number;
  messages: number;
}

/** Première alerte de chaque système (un ensemble de notations et leurs seuils), ou null. */
export function sights(scenario: Scenario, systems: readonly (readonly { scorer: Scorer; threshold: number }[])[]): (Sight | null)[] {
  const raid = scenario.raid!;
  const found: (Sight | null)[] = systems.map(() => null);
  const seen = new Set<string>();
  let messages = 0;
  let lastAt = raid.start;
  const isRaid = (e: SimEvent) => raid.members.has(e.type === "join" ? e.id : e.authorId);
  const window = new GuildWindow(scenario.events[0]!.at);
  let judgedAt = Number.NEGATIVE_INFINITY;
  for (const event of scenario.events) {
    if (event.type === "join") window.join(event);
    else window.message(event);
    if (isRaid(event)) {
      seen.add(event.type === "join" ? event.id : event.authorId);
      if (event.type === "message") messages++;
      lastAt = event.at;
    }
    if (event.type === "message") {
      if (event.at - judgedAt < SECOND) continue;
      judgedAt = event.at;
    }
    if (event.at < raid.start || event.at > lastAt + SLICE) continue;
    const kind: Kind = event.type === "join" ? "joins" : "messages";
    if (!enough(window, kind)) continue;
    let x: number[] | undefined;
    systems.forEach((system, i) => {
      if (found[i]) return;
      for (const { scorer, threshold } of system) {
        if (scorer.kind !== kind) continue;
        if (scorer.score(window, () => (x ??= featuresOf(window, kind))) >= threshold) {
          found[i] = { accounts: seen.size, messages };
          return;
        }
      }
    });
  }
  return found;
}
