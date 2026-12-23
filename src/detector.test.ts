import assert from "node:assert/strict";
import { test } from "node:test";
import { createDetector, featuresOf, type Model } from "./detector.js";
import { JOIN_FEATURES, MESSAGE_FEATURES } from "./features.js";
import { calmMonth, FAMILIES, raidScenario } from "./simulate/index.js";
import type { JoinEvent, MessageEvent } from "./types.js";
import { DAY, GuildWindow, JOINS_MAX, MESSAGES_MAX, MINUTE, SECOND } from "./window.js";

const T = Date.UTC(2026, 5, 1);
const join = (i: number, extra: Partial<JoinEvent> = {}): JoinEvent => ({
  id: `j${i}`, at: T + i * SECOND, accountCreatedAt: T - DAY, name: `zorglub${i}`, hasAvatar: false, memberCount: 500, ...extra,
});
const message = (i: number, extra: Partial<MessageEvent> = {}): MessageEvent => ({
  authorId: `a${i % 6}`, channelId: String(i % 3), at: T + i * SECOND, joinedAt: T - MINUTE,
  text: "rejoignez vite notre serveur pour gagner un cadeau", mentions: 0, links: 1, memberCount: 500, ...extra,
});

/** Un modèle qui répond toujours le même score. */
function always(score: number): Model {
  const head = (width: number) => ({
    network: { mean: Array(width).fill(0), std: Array(width).fill(1), layers: [{ weights: [[...Array(width).fill(0), Math.log(score / (1 - score))]] }] },
    raid: 0.9, doubt: 0.5,
  });
  return { joins: head(JOIN_FEATURES.length), messages: head(MESSAGE_FEATURES.length) };
}

test("le modèle livré voit une vague de comptes neufs, et l'explique", () => {
  const detector = createDetector();
  let last = detector.join("g", join(0));
  assert.equal(last.level, "calm");
  for (let i = 1; i < 25; i++) last = detector.join("g", join(i));
  assert.equal(last.level, "raid");
  assert.ok(last.reasons.includes("young-accounts") && last.reasons.includes("similar-names"), last.reasons.join());
  assert.equal(last.members.length, 25);
});

test("le modèle livré voit un même texte collé par plusieurs nouveaux", () => {
  const detector = createDetector();
  const verdicts = Array.from({ length: 24 }, (_, i) => detector.message("g", message(i)));
  const last = verdicts.at(-1)!;
  assert.equal(last.level, "raid");
  assert.ok(last.reasons.includes("copied-text"));
  assert.deepEqual([...last.members].sort(), ["a0", "a1", "a2", "a3", "a4", "a5"]);
});

test("les seuils donnent raid, doubt ou calm ; trop peu d'événements : calm", () => {
  for (const [score, level] of [[0.95, "raid"], [0.6, "doubt"], [0.2, "calm"]] as const) {
    const detector = createDetector({ model: always(score) });
    for (let i = 0; i < 7; i++) assert.equal(detector.join("g", join(i)).level, "calm");
    const verdict = detector.join("g", join(7));
    assert.equal(verdict.level, level);
    assert.equal(verdict.members.length > 0, level !== "calm");
  }
});

test("messages : un calcul par seconde au plus", () => {
  const detector = createDetector({ model: always(0.95) });
  assert.notEqual(detector.message("g", message(0)), null);
  assert.equal(detector.message("g", message(0, { at: T + 500 })), null);
  assert.notEqual(detector.message("g", message(1)), null);
});

test("les serveurs ne se mélangent pas, et le plus silencieux est oublié", () => {
  const detector = createDetector({ model: always(0.95), maxGuilds: 2 });
  for (let i = 0; i < 7; i++) detector.join("a", join(i));
  assert.equal(detector.join("b", join(7)).level, "calm");
  assert.equal(detector.join("a", join(8)).level, "raid");
  detector.join("c", join(9));
  assert.equal(detector.size, 2);
  assert.equal(detector.join("a", join(10)).level, "raid");
  detector.forget("a");
  assert.equal(detector.join("a", join(11)).level, "calm");
});

test("mémoire bornée, sans nom ni texte", () => {
  const window = new GuildWindow(T);
  for (let i = 0; i < 20_000; i++) {
    window.join(join(i, { at: T + i, name: `Nomsecret${i}` }));
    window.message(message(i, { at: T + i, text: `phrase confidentielle ${i}` }));
  }
  assert.ok(window.joins.length <= JOINS_MAX && window.messages.length <= MESSAGES_MAX);
  assert.doesNotMatch(JSON.stringify([window.joins, window.messages]), /secret|confidentielle/i);
  // Une horloge qui recule ne casse rien.
  window.join(join(0, { at: T - DAY }));
  assert.ok(featuresOf(window, "joins").every(Number.isFinite));
  assert.ok(featuresOf(window, "messages").every(Number.isFinite));
});

test("autant de valeurs que de noms, toujours finies", () => {
  const window = new GuildWindow(T);
  assert.equal(featuresOf(window, "joins").length, JOIN_FEATURES.length);
  assert.equal(featuresOf(window, "messages").length, MESSAGE_FEATURES.length);
  window.message(message(0, { text: "", joinedAt: null }));
  assert.ok(featuresOf(window, "messages").every(Number.isFinite));
});

test("simulateur : même graine, même histoire ; dans l'ordre du temps", () => {
  const strip = (s: ReturnType<typeof calmMonth>) => s.events.map((e) => [e.type, e.at]);
  assert.deepEqual(strip(calmMonth(3, 2)), strip(calmMonth(3, 2)));
  for (const family of FAMILIES) {
    const { events, raid } = raidScenario(family, 11);
    assert.ok(events.every((e, i) => i === 0 || e.at >= events[i - 1]!.at));
    assert.ok(raid!.members.size >= 3, family);
  }
});
