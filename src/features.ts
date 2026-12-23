// Ce que le réseau voit : des nombres tirés de la mémoire d'un serveur. Le même code sert à
// l'entraînement et au bot.
import { DAY, type GuildWindow, HOUR, type Join, MINUTE, SECOND, type Sent } from "./window.js";

export const JOIN_FEATURES = [
  "joins10s", "joins1m", "joins10m", "joins1h",
  "overHabit10m", "overHabit1h", "members", "growth1h", "history", "steadiness",
  ...["10m", "1h"].flatMap((w) =>
    ["age", "ageSpread", "under7d", "under30d", "sameDay", "noAvatar", "similarNames", "tailDigits"].map((n) => n + w),
  ),
] as const;

export const MESSAGE_FEATURES = [
  "messages10s", "messages1m", "messages10m", "authors1m", "authors10m", "perAuthor1m",
  "overHabit1m", "overHabit10m", "members", "history",
  "copied1m", "copied10m", "copiers10m", "copiedShort1m", "crossposted1m",
  "channels1m", "mentions1m", "links1m", "wordless1m",
  "newcomers1h", "newcomers1d", "newcomers7d", "newCopiers", "joins1h",
] as const;

const log = Math.log1p;
const share = <T>(list: readonly T[], test: (item: T) => boolean): number =>
  list.length === 0 ? 0 : list.reduce((n, item) => n + (test(item) ? 1 : 0), 0) / list.length;

/** Les éléments des `span` dernières millisecondes (la liste est dans l'ordre du temps). */
export function within<T extends { at: number }>(list: readonly T[], now: number, span: number): T[] {
  let from = list.length;
  while (from > 0 && now - list[from - 1]!.at < span) from--;
  return list.slice(from);
}

/** Part des comptes créés à moins de 24 h d'un autre compte du groupe. */
export function sameDayShare(joins: readonly Join[]): number {
  const dates = joins.map((j) => j.createdAt).sort((a, b) => a - b);
  return share(dates.map((d, i) => Math.min(d - (dates[i - 1] ?? -Infinity), (dates[i + 1] ?? Infinity) - d)), (gap) => gap < DAY);
}

function cohort(joins: readonly Join[], now: number): number[] {
  if (joins.length === 0) return [0, 0, 0, 0, 0, 0, 0, 0];
  const ages = joins.map((j) => Math.log10(Math.max(0.01, (now - j.createdAt) / DAY))).sort((a, b) => a - b);
  const at = (q: number) => ages[Math.floor(q * (ages.length - 1))]!;
  return [
    at(0.5),
    at(0.75) - at(0.25),
    share(joins, (j) => now - j.createdAt < 7 * DAY),
    share(joins, (j) => now - j.createdAt < 30 * DAY),
    sameDayShare(joins),
    share(joins, (j) => !j.hasAvatar),
    share(joins, (j) => j.similar),
    share(joins, (j) => j.tailDigits),
  ];
}

/** Écart type des délais entre arrivées, rapporté à leur moyenne : 0 pour un métronome, 1 au hasard. */
function steadiness(joins: readonly Join[]): number {
  const last = joins.slice(-20);
  if (last.length < 4) return 1;
  const gaps = last.slice(1).map((j, i) => j.at - last[i]!.at);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  if (mean === 0) return 0;
  return Math.min(3, Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) / mean);
}

export function joinFeatures(window: GuildWindow): number[] {
  const { joins, lastAt: now, since, members } = window;
  const m1 = within(joins, now, MINUTE).length;
  const m10 = within(joins, now, 10 * MINUTE);
  const habit = window.joinHabit.perHour(now, since);
  return [
    log(within(joins, now, 10 * SECOND).length), log(m1), log(m10.length), log(joins.length),
    Math.log((m10.length + 1) / (habit / 6 + 1)),
    Math.log((joins.length + 1) / (habit + 1)),
    Math.log10(members + 1),
    Math.log10(1 + (100 * joins.length) / (members + 1)),
    Math.min(1, (now - since) / DAY),
    steadiness(joins),
    ...cohort(m10, now),
    ...cohort(joins, now),
  ];
}

const authors = (list: readonly Sent[]) => new Set(list.map((m) => m.author)).size;
const newer = (m: Sent, now: number, span: number) => m.joinedAt !== null && now - m.joinedAt < span;

export function messageFeatures(window: GuildWindow): number[] {
  const { messages, lastAt: now, since, members } = window;
  const m1 = within(messages, now, MINUTE);
  const long = m1.filter((m) => !m.short);
  const copied10 = messages.filter((m) => m.copied && !m.short);
  const writers = authors(m1);
  const habit = window.messageHabit.perHour(now, since);
  return [
    log(within(messages, now, 10 * SECOND).length), log(m1.length), log(messages.length),
    log(writers), log(authors(messages)), log(m1.length / Math.max(1, writers)),
    Math.log((m1.length + 1) / (habit / 60 + 1)),
    Math.log((messages.length + 1) / (habit / 6 + 1)),
    Math.log10(members + 1),
    Math.min(1, (now - since) / DAY),
    share(long, (m) => m.copied),
    share(messages, (m) => m.copied && !m.short),
    log(authors(copied10)),
    share(m1, (m) => m.short && m.copied),
    share(m1, (m) => m.crossposted),
    log(new Set(m1.map((m) => m.channel)).size),
    log(m1.reduce((n, m) => n + Math.min(20, m.mentions), 0) / Math.max(1, m1.length)),
    share(m1, (m) => m.links > 0),
    share(m1, (m) => m.wordless),
    share(m1, (m) => newer(m, now, HOUR)),
    share(m1, (m) => newer(m, now, DAY)),
    share(m1, (m) => newer(m, now, 7 * DAY)),
    share(copied10, (m) => newer(m, now, 7 * DAY)),
    log(window.joins.length),
  ];
}
