// Les règles simples que le modèle doit battre : compter des arrivées ou des auteurs, avec une
// condition facultative. Le score est le compte ; l'évaluation choisit le seuil.
import { within } from "./features.js";
import type { Kind } from "./types.js";
import { DAY, type GuildWindow, HOUR, MINUTE } from "./window.js";

export interface Rule {
  name: string;
  kind: Kind;
  score(window: GuildWindow): number;
}

const label = (span: number) => (span >= HOUR ? "1 h" : `${span / MINUTE} min`);

function joinRule(span: number, share: number): Rule {
  return {
    name: `arrivées en ${label(span)}${share > 0 ? `, ${share * 100} % suspectes` : ""}`,
    kind: "joins",
    score(window) {
      const recent = within(window.joins, window.lastAt, span);
      if (share === 0) return recent.length;
      const odd = recent.filter((j) => j.similar || window.lastAt - j.createdAt < 7 * DAY).length;
      return odd >= share * recent.length ? recent.length : 0;
    },
  };
}

function messageRule(span: number, share: number, copied: boolean): Rule {
  return {
    name: `auteurs en ${label(span)}${copied ? ", même texte" : ""}${share > 0 ? `, ${share * 100} % nouveaux` : ""}`,
    kind: "messages",
    score(window) {
      const recent = within(window.messages, window.lastAt, span).filter((m) => !copied || (m.copied && !m.short));
      const fresh = recent.filter((m) => m.joinedAt !== null && window.lastAt - m.joinedAt < DAY).length;
      return fresh >= share * recent.length ? new Set(recent.map((m) => m.author)).size : 0;
    },
  };
}

export const RULES: readonly Rule[] = [
  ...[MINUTE, 10 * MINUTE, HOUR].flatMap((span) => [0, 0.3, 0.5, 0.7].map((share) => joinRule(span, share))),
  ...[MINUTE, 10 * MINUTE].flatMap((span) => [0, 0.3, 0.6].flatMap((share) => [true, false].map((copied) => messageRule(span, share, copied)))),
];

/** La règle du bot aujourd'hui : 10 arrivées en une minute. */
export const CURRENT = { rule: RULES[0]!, threshold: 10 } as const;
