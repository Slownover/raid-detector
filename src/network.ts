// Réseau de neurones à couches denses (ReLU), une sortie entre 0 et 1. Sans couche cachée, c'est
// le modèle livré : une somme pondérée des mesures (régression logistique). Calcul et
// entraînement (Adam), sans bibliothèque.

export interface Layer {
  /** Une ligne par neurone, bias en dernier. */
  weights: number[][];
}

export interface Network {
  /** Moyenne et écart type de chaque entrée sur les données apprises. */
  mean: number[];
  std: number[];
  layers: Layer[];
}

export interface Sample {
  x: number[];
  y: 0 | 1;
  weight: number;
}

/** Une entrée très loin de ce qui a été appris ne doit pas emballer le réseau. */
const CLIP = 5;

export function predict(network: Network, x: readonly number[]): number {
  if (x.length !== network.mean.length) throw new Error(`${x.length} entrées, ${network.mean.length} attendues`);
  let values = x.map((v, i) => Math.max(-CLIP, Math.min(CLIP, (v - network.mean[i]!) / network.std[i]!)));
  network.layers.forEach(({ weights }, depth) => {
    const last = depth === network.layers.length - 1;
    values = weights.map((row) => {
      let z = row[row.length - 1]!;
      for (let i = 0; i < values.length; i++) z += row[i]! * values[i]!;
      return last ? z : Math.max(0, z);
    });
  });
  const score = 1 / (1 + Math.exp(-values[0]!));
  if (!Number.isFinite(score)) throw new Error("Score invalide");
  return score;
}

/**
 * Entraîne un modèle. Sans couche cachée par défaut : un réseau ne voit pas plus de raids d'un type
 * inconnu et donne plus de fausses alertes (voir docs/modele.md).
 * Même `random`, mêmes données : mêmes poids.
 */
export function train(
  samples: readonly Sample[],
  random: () => number,
  { hidden = [] as number[], epochs = 5, rate = 0.002, decay = 1e-4, batch = 64 } = {},
): Network {
  const width = samples[0]!.x.length;
  const n = samples.length;
  const mean = Array.from({ length: width }, (_, i) => samples.reduce((a, s) => a + s.x[i]!, 0) / n);
  const std = mean.map((m, i) => Math.max(1e-3, Math.sqrt(samples.reduce((a, s) => a + (s.x[i]! - m) ** 2, 0) / n)));
  const inputs = samples.map((s) =>
    Float64Array.from(s.x, (v, i) => Math.max(-CLIP, Math.min(CLIP, (v - mean[i]!) / std[i]!))),
  );

  const sizes = [width, ...hidden, 1];
  // Couche l : sizes[l + 1] lignes de sizes[l] poids, puis un biais.
  const layers = sizes.slice(1).map((out, l) => {
    const cols = sizes[l]! + 1;
    const w = new Float64Array(out * cols);
    const scale = Math.sqrt(2 / sizes[l]!);
    for (let i = 0; i < w.length; i++) {
      if (i % cols !== cols - 1) w[i] = scale * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    }
    return { out, cols, w, grad: new Float64Array(w.length), m: new Float64Array(w.length), v: new Float64Array(w.length) };
  });
  const values = sizes.map((s) => new Float64Array(s));
  const errors = sizes.map((s) => new Float64Array(s));
  const order = samples.map((_, i) => i);
  let step = 0;

  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const speed = rate * 0.5 * (1 + Math.cos((Math.PI * epoch) / epochs));
    for (let from = 0; from < n; from += batch) {
      const to = Math.min(n, from + batch);
      for (const l of layers) l.grad.fill(0);
      for (let b = from; b < to; b++) {
        const index = order[b]!;
        values[0] = inputs[index]!;
        for (let l = 0; l < layers.length; l++) {
          const { out, cols, w } = layers[l]!;
          const input = values[l]!;
          const output = values[l + 1]!;
          for (let r = 0; r < out; r++) {
            let z = w[r * cols + cols - 1]!;
            for (let c = 0; c < cols - 1; c++) z += w[r * cols + c]! * input[c]!;
            output[r] = l === layers.length - 1 || z > 0 ? z : 0;
          }
        }
        const { y, weight } = samples[index]!;
        errors[layers.length]![0] = (1 / (1 + Math.exp(-values[layers.length]![0]!)) - y) * weight;
        for (let l = layers.length - 1; l >= 0; l--) {
          const { out, cols, w, grad } = layers[l]!;
          const input = values[l]!;
          const back = errors[l]!.fill(0);
          for (let r = 0; r < out; r++) {
            const e = errors[l + 1]![r]!;
            if (e === 0 || (l < layers.length - 1 && values[l + 1]![r] === 0)) continue;
            for (let c = 0; c < cols - 1; c++) {
              grad[r * cols + c]! += e * input[c]!;
              back[c]! += e * w[r * cols + c]!;
            }
            grad[r * cols + cols - 1]! += e;
          }
        }
      }
      step++;
      const fixM = 1 - 0.9 ** step;
      const fixV = 1 - 0.999 ** step;
      for (const { w, grad, m, v } of layers) {
        for (let i = 0; i < w.length; i++) {
          const g = grad[i]! / (to - from);
          m[i] = 0.9 * m[i]! + 0.1 * g;
          v[i] = 0.999 * v[i]! + 0.001 * g * g;
          w[i]! -= speed * (m[i]! / fixM / (Math.sqrt(v[i]! / fixV) + 1e-8) + decay * w[i]!);
        }
      }
    }
  }
  const round = (value: number) => Number(value.toPrecision(6));
  return {
    mean: mean.map(round),
    std: std.map(round),
    layers: layers.map(({ out, cols, w }) => ({
      weights: Array.from({ length: out }, (_, r) => Array.from(w.subarray(r * cols, (r + 1) * cols), round)),
    })),
  };
}
