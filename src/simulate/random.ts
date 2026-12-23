/** Tirages reproductibles : même graine, même suite. */
export class Random {
  #state: number;
  constructor(seed: number) {
    this.#state = seed >>> 0;
  }
  next = (): number => {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  between(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
  /** Autant de chances entre 1 et 10 qu'entre 10 et 100. */
  scale(min: number, max: number): number {
    return Math.exp(this.between(Math.log(min), Math.log(max)));
  }
  int(min: number, max: number): number {
    return Math.floor(this.between(min, max + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)]!;
  }
  normal(): number {
    return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(2 * Math.PI * this.next());
  }
  /** Délai avant le prochain événement d'un phénomène qui arrive au hasard. */
  wait(mean: number): number {
    return -mean * Math.log(1 - this.next());
  }
}
