// pnpm evaluate : le modèle livré contre un réseau de neurones et des règles simples, au même taux de fausses alertes. Il faut
// avoir lancé pnpm train. Chaque famille de raids est jugée par un modèle qui ne l'a pas apprise.
import { readFileSync, writeFileSync } from "node:fs";
import { CURRENT, RULES } from "./baseline.js";
import type { Model } from "./detector.js";
import { calmMonths, fit, KINDS, type Lesson, RAID_PER_MONTH, raids, SEEDS } from "./learn.js";
import { CalmScores, networkScorer, ruleScorer, type Scorer, sights } from "./measure.js";
import { loadScenarios } from "./scenarios.js";
import { CALM_NAMES, calmEvent, FAMILIES } from "./simulate/index.js";
import type { Kind } from "./types.js";

const MONTHS = 100;
const RAIDS = 60;
/** Le réseau concurrent : plus grand, il est moins bon. */
const HIDDEN = [8];
const root = new URL("../", import.meta.url);
type Part = { scorer: Scorer; threshold: number };
type System = { name: string; parts: Part[] };

const model = JSON.parse(readFileSync(new URL("models/raid.json", root), "utf8")) as Model;
const lessons: Lesson[] = readFileSync(new URL("data/lessons.jsonl", root), "utf8").split("\n").map((line) => {
  const [kind, family, y, x] = JSON.parse(line) as [Kind, string, 0 | 1, number[]];
  return { kind, family, y, x, weight: 1 };
});
const startedAt = Date.now();
const say = (text: string) => console.error(`[${Math.round((Date.now() - startedAt) / 1000)} s] ${text}`);

const straight = KINDS.map((k) => networkScorer(k, k, model[k].network));
const blind = new Map(FAMILIES.map((family) => {
  const networks = fit(lessons, { without: family, hidden: HIDDEN });
  return [family, KINDS.map((k) => networkScorer(k, k, networks[k]))];
}));
const blindLinear = new Map(FAMILIES.map((family) => {
  const networks = fit(lessons, { without: family });
  return [family, KINDS.map((k) => networkScorer(k, k, networks[k]))];
}));
const network = fit(lessons, { hidden: HIDDEN });
const full = KINDS.map((k) => networkScorer(k, k, network[k]));
const rules = RULES.map(ruleScorer);
say("modèles sans chaque famille entraînés");

// Les seuils de tous les concurrents, sur les mêmes mois calmes.
const all = [...full, ...straight, ...rules, ...[...blind.values(), ...blindLinear.values()].flat()];
const tuning = new CalmScores(all);
for (const month of calmMonths("tune", MONTHS)) tuning.add(month);
const part = (scorer: Scorer): Part => ({ scorer, threshold: tuning.threshold(scorer, RAID_PER_MONTH) });
say("seuils réglés");

// La meilleure règle de chaque sorte : celle qui voit le plus de raids d'apprentissage.
const parts = rules.map(part);
const wins = parts.map(() => 0);
for (const raid of raids("learn", 25)) sights(raid, parts.map((p) => [p])).forEach((s, i) => { if (s) wins[i]!++; });
const best = (kind: Kind) => parts.filter((p) => p.scorer.kind === kind).sort((a, b) => wins[parts.indexOf(b)]! - wins[parts.indexOf(a)]!)[0]!;
const systems: System[] = [
  { name: "règle actuelle", parts: [{ scorer: rules[0]!, threshold: CURRENT.threshold }] },
  { name: "meilleures règles", parts: KINDS.map(best) },
  { name: "modèle linéaire", parts: straight.map(part) },
  { name: "réseau", parts: full.map(part) },
];
say(`meilleures règles : ${systems[1]!.parts.map((p) => `${p.scorer.name} ≥ ${p.threshold}`).join(" ; ")}`);

const testing = new CalmScores(systems.flatMap((s) => s.parts.map((p) => p.scorer)));
for (const month of calmMonths("test", MONTHS)) testing.add(month);
say("mois calmes de test rejoués");

const lines: string[] = [];
const median = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
const row = (cells: unknown[]) => lines.push(`| ${cells.join(" | ")} |`);
row(["", ...systems.map((s) => s.name), "linéaire sans cette famille", "réseau sans cette famille"]);
row(Array(systems.length + 3).fill("---"));
row(["fausses alertes par mois", ...systems.map((s) => (s.parts.reduce((n, p) => n + testing.alarms(p.scorer, p.threshold), 0) / testing.months).toFixed(2)), "–", "–"]);
const totals = Array(systems.length + 2).fill(0) as number[];
for (const family of FAMILIES) {
  const contenders = [...systems.map((s) => s.parts), blindLinear.get(family)!.map(part), blind.get(family)!.map(part)];
  const results = contenders.map(() => [] as number[]);
  let count = 0;
  for (const raid of raids("test", RAIDS, [family])) {
    count++;
    sights(raid, contenders).forEach((s, i) => { if (s) results[i]!.push(s.messages > 0 && family !== "hidden" ? s.messages : s.accounts); });
  }
  results.forEach((r, i) => (totals[i]! += r.length / count));
  row([family, ...results.map((r) => `${Math.round((100 * r.length) / count)} % (${median(r) ?? "–"})`)]);
}
row(["**moyenne**", ...totals.map((t) => `**${Math.round((100 * t) / FAMILIES.length)} %**`)]);
say("raids de test rejoués");


lines.push("");
row(["moment normal pris pour un raid", ...systems.map((s) => s.name)]);
row(Array(systems.length + 1).fill("---"));
for (const name of CALM_NAMES) {
  const wrong = systems.map(() => 0);
  for (let i = 0; i < RAIDS; i++) sights(calmEvent(name, SEEDS.test + 900_000 + i), systems.map((s) => s.parts)).forEach((s, k) => { if (s) wrong[k]!++; });
  row([name, ...wrong.map((n) => `${Math.round((100 * n) / RAIDS)} %`)]);
}

// Le jeu final a été écrit avant les dernières corrections : --final ne sert qu'à la dernière mesure.
for (const set of process.argv.includes("--final") ? (["scenarios", "final"] as const) : (["scenarios"] as const)) {
lines.push("");
row([`scénario écrit à la main (${set})`, "attendu", ...systems.map((s) => s.name)]);
row(Array(systems.length + 2).fill("---"));
for (const s of loadScenarios(set)) {
  const members = new Set(s.events.filter((e) => e.at >= s.start).map((e) => (e.type === "join" ? e.id : e.authorId)));
  const seen = sights({ family: s.name, events: s.events, days: 1, raid: { start: s.start, members } }, systems.map((x) => x.parts));
  row([s.name, s.raid ? "raid" : "calme", ...seen.map((x) => ((x !== null) === s.raid ? "✅" : "❌") + (x ? ` alerte à ${x.accounts} comptes` : " rien"))]);
}
}
writeFileSync(new URL("data/evaluation.md", root), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
