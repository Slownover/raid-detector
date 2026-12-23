// Les scénarios écrits à la main (fixtures/scenarios). Rien ici ne vient du simulateur, exprès.
import { readdirSync, readFileSync } from "node:fs";
import type { SimEvent } from "./simulate/index.js";
import { DAY, HOUR, MINUTE, SECOND } from "./window.js";

interface Written {
  raid: boolean;
  why: string;
  members: number;
  quiet: { hours: number; joinMinutes: number; messageMinutes: number };
  joins: [number, string, number, boolean][];
  messages: [number, string, number | null, number, string, number, number][];
}

const NOW = Date.UTC(2026, 5, 10, 18);
const VISITORS = ["Paola", "greg.m", "Timéo", "Ursula", "bobby33", "Naïma", "Loïc", "steph_", "Karl", "Yuki", "Oriane", "petitprince"];
const TALK = [
  "vous avez vu le match hier", "je teste le nouveau niveau ce soir", "ok", "quelqu'un sait où est le salon musique",
  "mon clavier est mort", "haha", "j'arrive dans dix minutes", "la mise à jour est énorme", "non pas encore", "bon appétit",
  "il pleut encore ici", "on se retrouve sur le vocal", "merci", "c'est quoi le mot de passe de la partie", "je regarde une série en attendant",
];

export function loadScenarios(set: "scenarios" | "final" = "scenarios"): { name: string; raid: boolean; why: string; start: number; events: SimEvent[] }[] {
  const folder = new URL(`../fixtures/${set}/`, import.meta.url);
  return readdirSync(folder).filter((f) => f.endsWith(".json")).sort().map((file) => {
    const s = JSON.parse(readFileSync(new URL(file, folder), "utf8")) as Written;
    const events: SimEvent[] = [];
    const arrived = new Map(s.joins.map(([t, name]) => [name, NOW + t * SECOND]));
    const from = NOW - s.quiet.hours * HOUR;
    let i = 0;
    for (let at = from; at < NOW; at += s.quiet.joinMinutes * MINUTE * (0.5 + ((i * 7) % 10) / 9)) {
      const name = VISITORS[i % VISITORS.length]!;
      events.push({ type: "join", id: `v${i}`, at, name, accountCreatedAt: at - (40 + ((i * 397) % 1900)) * DAY, hasAvatar: i % 4 !== 0, memberCount: s.members });
      i++;
    }
    i = 0;
    for (let at = from; at < NOW; at += s.quiet.messageMinutes * MINUTE * (0.4 + ((i * 7) % 13) / 10)) {
      events.push({ type: "message", authorId: `h${(i * 5) % 9}`, channelId: String(1 + (i % 2)), at, joinedAt: at - (30 + i % 300) * DAY, text: TALK[(i * 4) % TALK.length]!, mentions: 0, links: 0, memberCount: s.members });
      i++;
    }
    for (const [t, name, age, hasAvatar] of s.joins) {
      const at = NOW + t * SECOND;
      events.push({ type: "join", id: name, at, name, accountCreatedAt: at - age * DAY, hasAvatar, memberCount: s.members });
    }
    for (const [t, author, since, channel, text, mentions, links] of s.messages) {
      const at = NOW + t * SECOND;
      const joinedAt = since === null ? (arrived.get(author) ?? null) : at - since * DAY;
      events.push({ type: "message", authorId: author, channelId: String(channel), at, joinedAt, text, mentions, links, memberCount: s.members });
    }
    events.sort((a, b) => a.at - b.at);
    return { name: file.slice(0, -5), raid: s.raid, why: s.why, start: NOW, events };
  });
}
