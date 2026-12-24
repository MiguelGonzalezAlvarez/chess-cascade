/**
 * Deterministic Mulberry32 PRNG.
 * All simulation randomness MUST flow through this module using `state.rngState`.
 */

export interface RngStep {
  readonly value: number;
  readonly nextState: number;
}

/**
 * Advances a 32-bit seed state and returns a float in [0, 1).
 */
export function nextRandom(seedState: number): RngStep {
  const state = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: state >>> 0 };
}

/**
 * Returns a deterministic integer in [min, max] inclusive.
 */
export function nextRandomInt(
  seedState: number,
  min: number,
  max: number,
): { readonly value: number; readonly nextState: number } {
  if (max < min) {
    throw new Error(`Invalid random int bounds: [${min}, ${max}]`);
  }
  const step = nextRandom(seedState);
  const value = min + Math.floor(step.value * (max - min + 1));
  return { value, nextState: step.nextState };
}

/**
 * Deterministically picks one item from a non-empty array.
 */
export function pickRandom<T>(
  seedState: number,
  items: readonly T[],
): { readonly value: T; readonly nextState: number } {
  if (items.length === 0) {
    throw new Error('Cannot pickRandom from an empty array');
  }
  const step = nextRandomInt(seedState, 0, items.length - 1);
  const picked = items[step.value];
  if (picked === undefined) {
    throw new Error('Unexpected undefined element during pickRandom');
  }
  return { value: picked, nextState: step.nextState };
}
