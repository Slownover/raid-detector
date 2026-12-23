// Barrière de « pnpm train » : le nouveau modèle remplace l'ancien, sauf s'il voit nettement moins
// de raids. Les deux sont réglés sur le même taux de fausses alertes, seuls les raids comptent.
// Test du signe repris de scam-detector.

/** Chance qu'au moins `worse` des réponses qui changent empirent, si chacune tombait à pile ou face. */
export function signTest(worse: number, better: number): number {
  const n = worse + better;
  let logCombinations = 0;
  let p = 0;
  for (let k = 0; k <= n; k++) {
    if (k >= worse) p += Math.exp(logCombinations - n * Math.LN2);
    logCombinations += Math.log((n - k) / (k + 1));
  }
  return Math.min(1, p);
}

export function judge(before: readonly boolean[], after: readonly boolean[]): { better: number; worse: number; accepted: boolean } {
  let better = 0;
  let worse = 0;
  before.forEach((seen, i) => {
    if (seen && !after[i]) worse++;
    if (!seen && after[i]) better++;
  });
  return { better, worse, accepted: signTest(worse, better) >= 0.05 };
}
