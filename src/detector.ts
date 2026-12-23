import { readFileSync } from "node:fs";
import { JOIN_FEATURES, joinFeatures, MESSAGE_FEATURES, messageFeatures, sameDayShare, within } from "./features.js";
import { type Network, predict } from "./network.js";
import type { JoinEvent, Kind, Level, MessageEvent, Reason, Verdict } from "./types.js";
import { DAY, GuildWindow, HOUR, MINUTE, SECOND } from "./window.js";

export interface Head {
  network: Network;
  /** Scores à partir desquels le verdict est `raid`, puis `doubt`. */
  raid: number;
  doubt: number;
}

export interface Model {
  joins: Head;
  messages: Head;
}

export interface DetectorOptions {
  model?: Model;
  /** Serveurs suivis en même temps (défaut 5 000) : au-delà, le plus silencieux est oublié. */
  maxGuilds?: number;
}

export interface Detector {
  join(guildId: string, event: JoinEvent): Verdict;
  /** `null` : non analysé, un calcul a déjà eu lieu dans la seconde. Le message compte quand même. */
  message(guildId: string, event: MessageEvent): Verdict | null;
  forget(guildId: string): void;
  /** Serveurs suivis. */
  readonly size: number;
}

/** Moins d'arrivées en une heure, ou moins d'auteurs en dix minutes : jamais un raid. */
export const JOINS_MIN = 8;
export const AUTHORS_MIN = 3;
const MEMBERS_MAX = 50;

/** Assez d'événements pour en juger ; les mêmes bornes servent à l'entraînement. */
export function enough(window: GuildWindow, kind: Kind): boolean {
  if (kind === "joins") return window.joins.length >= JOINS_MIN;
  const seen = new Set<string>();
  for (const { author } of window.messages) {
    seen.add(author);
    if (seen.size >= AUTHORS_MIN) return true;
  }
  return false;
}

export const featuresOf = (window: GuildWindow, kind: Kind): number[] =>
  kind === "joins" ? joinFeatures(window) : messageFeatures(window);

function explain(window: GuildWindow, kind: Kind): { reasons: Reason[]; members: string[] } {
  const now = window.lastAt;
  const x = featuresOf(window, kind);
  const names: readonly string[] = kind === "joins" ? JOIN_FEATURES : MESSAGE_FEATURES;
  const value = (name: string) => x[names.indexOf(name)]!;
  const found: [Reason, boolean][] =
    kind === "joins"
      ? [
          ["many-joins", value("overHabit10m") > 1.6 || value("overHabit1h") > 1.6],
          ["young-accounts", value("under30d1h") >= 0.5],
          ["no-avatar", value("noAvatar1h") >= 0.6],
          ["similar-names", value("similarNames1h") >= 0.4],
          ["same-creation-day", value("sameDay1h") >= 0.5 && value("under30d1h") < 0.5],
        ]
      : [
          ["copied-text", value("copied10m") >= 0.3],
          ["many-channels", value("crossposted1m") >= 0.2],
          ["mentions", value("mentions1m") >= Math.log1p(1)],
          ["links", value("links1m") >= 0.4],
          ["newcomers", value("newcomers1d") >= 0.4],
        ];
  let ids: string[];
  if (kind === "joins") {
    const young = (j: { createdAt: number }) => now - j.createdAt < 30 * DAY;
    const batch = sameDayShare(window.joins) >= 0.5;
    const suspects = window.joins.filter((j) => young(j) || j.similar);
    const recent = within(window.joins, now, 10 * MINUTE);
    ids = (suspects.length >= JOINS_MIN && !batch ? suspects : recent.length >= JOINS_MIN ? recent : window.joins).map((j) => j.id);
  } else {
    const recent = within(window.messages, now, MINUTE);
    const copied = window.messages.filter((m) => m.copied && !m.short);
    const fresh = recent.filter((m) => m.joinedAt !== null && now - m.joinedAt < 24 * HOUR);
    ids = (copied.length >= AUTHORS_MIN ? copied : fresh.length > 0 ? fresh : recent).map((m) => m.author);
  }
  return {
    reasons: found.filter(([, yes]) => yes).map(([reason]) => reason),
    members: [...new Set(ids)].slice(-MEMBERS_MAX),
  };
}

function loadModel(): Model {
  return JSON.parse(readFileSync(new URL("../models/raid.json", import.meta.url), "utf8")) as Model;
}

/** Suit les serveurs en mémoire et juge chaque arrivée et chaque message. */
export function createDetector(options: DetectorOptions = {}): Detector {
  const model = options.model ?? loadModel();
  const maxGuilds = options.maxGuilds ?? 5000;
  // Dans l'ordre de la dernière activité.
  const guilds = new Map<string, { window: GuildWindow; judgedAt: number }>();

  function follow(guildId: string, at: number) {
    let guild = guilds.get(guildId);
    if (guild) guilds.delete(guildId);
    else {
      guild = { window: new GuildWindow(at), judgedAt: Number.NEGATIVE_INFINITY };
      if (guilds.size >= maxGuilds) guilds.delete(guilds.keys().next().value!);
    }
    guilds.set(guildId, guild);
    return guild;
  }

  function judge(window: GuildWindow, kind: Kind): Verdict {
    const calm: Verdict = { level: "calm", kind, score: 0, reasons: [], members: [] };
    if (!enough(window, kind)) return calm;
    const head = model[kind];
    const score = predict(head.network, featuresOf(window, kind));
    const level: Level = score >= head.raid ? "raid" : score >= head.doubt ? "doubt" : "calm";
    return level === "calm" ? { ...calm, score } : { level, kind, score, ...explain(window, kind) };
  }

  return {
    join(guildId, event) {
      const { window } = follow(guildId, event.at);
      window.join(event);
      return judge(window, "joins");
    },
    message(guildId, event) {
      const guild = follow(guildId, event.at);
      guild.window.message(event);
      if (event.at - guild.judgedAt < SECOND) return null;
      guild.judgedAt = event.at;
      return judge(guild.window, "messages");
    },
    forget(guildId) {
      guilds.delete(guildId);
    },
    get size() {
      return guilds.size;
    },
  };
}
