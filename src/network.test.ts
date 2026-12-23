import assert from "node:assert/strict";
import { test } from "node:test";
import { signTest, judge } from "./gate.js";
import { predict, type Sample, train } from "./network.js";
import { Random } from "./simulate/random.js";

/** « Ou exclusif » : impossible pour un modèle linéaire. */
const xor: Sample[] = Array.from({ length: 400 }, (_, i) => {
  const random = new Random(i);
  const [a, b] = [random.next(), random.next()];
  return { x: [a, b], y: a > 0.5 !== b > 0.5 ? 1 : 0, weight: 1 };
});

test("apprend une frontière non linéaire", () => {
  const network = train(xor, new Random(1).next, { hidden: [16, 8], epochs: 150, rate: 0.01 });
  const right = xor.filter((s) => predict(network, s.x) > 0.5 === (s.y === 1)).length;
  assert.ok(right > 370, `${right} sur 400`);
});

test("même graine, mêmes poids", () => {
  const once = () => JSON.stringify(train(xor, new Random(5).next, { hidden: [32, 16], epochs: 3 }));
  assert.equal(once(), once());
});

test("une entrée manquante ou invalide lève une erreur", () => {
  const network = train(xor, new Random(1).next, { epochs: 1 });
  assert.throws(() => predict(network, [1]));
  assert.throws(() => predict(network, [Number.NaN, 1]));
});

test("barrière : refuse seulement un recul net", () => {
  assert.equal(signTest(0, 0), 1);
  assert.equal(judge(Array(5).fill(true), Array(5).fill(false)).accepted, false);
  assert.equal(judge(Array(4).fill(true), Array(4).fill(false)).accepted, true);
});
