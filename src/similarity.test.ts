import assert from "node:assert/strict";
import { test } from "node:test";
import { alike, fingerprint, normalize } from "./similarity.js";

const print = (text: string) => fingerprint(normalize(text));

test("normalise accents, casse, ponctuation et chiffres déguisés", () => {
  assert.equal(normalize("  Le ST4FF, volé !! "), "le staff vole");
  assert.equal(normalize("fr\u200Bee n1tro"), "free nitro");
});

test("un texte à peine modifié reste ressemblant, un autre non", () => {
  const text = "le staff de ce serveur vole votre argent, venez voir les preuves chez nous";
  assert.ok(alike(print(text), print(`${text.toUpperCase()} !!! 👀`)));
  assert.ok(alike(print(text), print(text.replace("vole votre", "vole vraiment votre"))));
  assert.ok(!alike(print(text), print("quelqu'un sait où est le salon musique ce soir après le match")));
});

test("un texte vide ou très long ne pose pas de problème", () => {
  assert.equal(print("").length, 16);
  assert.equal(print("a".repeat(1_000_000)).length, 16);
});
