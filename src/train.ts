// pnpm train : apprend sur des serveurs simulés, règle les seuils, puis remplace models/raid.json
// si le nouveau modèle n'est pas nettement moins bon. Environ cinq minutes sur un seul cœur.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Model } from "./detector.js";
import { judge } from "./gate.js";
import { calmMonths, fit, KINDS, type Lesson, lessonsOfMonth, lessonsOfRaid, raids, tune } from "./learn.js";
import { networkScorer, sights } from "./measure.js";
import { Random } from "./simulate/index.js";

const MONTHS = 100;
const RAIDS = 150;
const file = new URL("../models/raid.json", import.meta.url);
const startedAt = Date.now();
const say = (text: string) => console.log(`[${Math.round((Date.now() - startedAt) / 1000)} s] ${text}`);

const random = new Random(1);
const lessons: Lesson[] = [];
for (const raid of raids("learn", RAIDS)) lessons.push(...lessonsOfRaid(raid, random));
say(`${lessons.length} instants de raids`);
const calm: Lesson[] = [];
for (const month of calmMonths("learn", MONTHS)) calm.push(...lessonsOfMonth(month, random));
say(`${calm.length} instants calmes`);

// Second tour : les instants calmes que le premier réseau prend pour des raids.
const first = fit([...lessons, ...calm], { epochs: 5 });
const rough = { joins: { network: first.joins, raid: 1, doubt: 1 }, messages: { network: first.messages, raid: 1, doubt: 1 } };
for (const month of calmMonths("learn", MONTHS)) calm.push(...lessonsOfMonth(month, random, rough));
lessons.push(...calm);
say(`${lessons.length} instants en tout`);

mkdirSync(new URL("../data/", import.meta.url), { recursive: true });
writeFileSync(
  new URL("../data/lessons.jsonl", import.meta.url),
  lessons.map((l) => JSON.stringify([l.kind, l.family, l.y, l.x.map((v) => Number(v.toPrecision(5)))])).join("\n"),
);

const networks = fit(lessons);
say("réseaux entraînés");
const model = tune(networks, calmMonths("tune", MONTHS));
say(`seuils : ${KINDS.map((k) => `${k} ${model[k].raid.toFixed(3)} / ${model[k].doubt.toFixed(3)}`).join(", ")}`);

if (existsSync(file) && !process.argv.includes("--force")) {
  const old = JSON.parse(readFileSync(file, "utf8")) as Model;
  const system = (m: Model) => KINDS.map((k) => ({ scorer: networkScorer(k, k, m[k].network), threshold: m[k].raid }));
  const seen: [boolean, boolean][] = [];
  for (const raid of raids("tune", 40)) {
    const [before, after] = sights(raid, [system(old), system(model)]);
    seen.push([before !== null, after !== null]);
  }
  const { better, worse, accepted } = judge(seen.map(([b]) => b), seen.map(([, a]) => a));
  say(`raids mieux vus : ${better}, moins bien vus : ${worse}`);
  if (!accepted) {
    say("Le nouveau modèle voit nettement moins de raids : l'ancien est gardé (--force pour passer outre).");
    process.exit(1);
  }
}
writeFileSync(file, `${JSON.stringify(model)}\n`);
say("models/raid.json écrit");
