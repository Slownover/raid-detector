// Ressemblance entre deux textes sans garder les textes : chacun devient SIZE nombres (MinHash).
// La part de nombres égaux estime la part de morceaux de trois lettres en commun.

export const SIZE = 16;
/** Au moins la moitié des morceaux en commun : le même texte, à quelques mots près. */
const SAME_MIN = 8;
const LENGTH_MAX = 400;

export type Print = Uint32Array;

const LOOKALIKES: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

/** Minuscules sans accents, chiffres « leet » remplacés entre des lettres, ponctuation retirée. */
export function normalize(text: string): string {
  return text
    .slice(0, LENGTH_MAX * 2)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .replace(/(?<=\p{L})[013457@$](?=\p{L})/gu, (c) => LOOKALIKES[c] ?? c)
    .replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]+/gu, " ")
    .trim()
    .slice(0, LENGTH_MAX);
}

function mix(value: number): number {
  let h = value | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const SEEDS = Uint32Array.from({ length: SIZE }, (_, i) => mix((i + 1) * 0x9e3779b1));

/** Empreinte d'un texte déjà normalisé. */
export function fingerprint(normalized: string): Print {
  const print = new Uint32Array(SIZE).fill(0xffffffff);
  const padded = ` ${normalized} `;
  for (let i = 0; i + 2 < padded.length; i++) {
    const gram =
      Math.imul(padded.charCodeAt(i), 0x01000193) ^
      Math.imul(padded.charCodeAt(i + 1), 0x0100c5) ^
      Math.imul(padded.charCodeAt(i + 2), 0x9e3779b1);
    for (let k = 0; k < SIZE; k++) {
      const h = mix(gram ^ SEEDS[k]!);
      if (h < print[k]!) print[k] = h;
    }
  }
  return print;
}

export function alike(a: Print, b: Print, min = SAME_MIN): boolean {
  // Presque toutes les paires diffèrent : on s'arrête dès que le compte n'est plus atteignable.
  let spare = SIZE - min;
  for (let k = 0; k < SIZE; k++) if (a[k] !== b[k] && --spare < 0) return false;
  return true;
}
