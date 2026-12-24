import type { BoardConfig, Coord, Vec2 } from './types';

export const ORTHOGONAL_DIRS: readonly Vec2[] = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];

export const DIAGONAL_DIRS: readonly Vec2[] = [
  { dx: 1, dy: 1 },
  { dx: 1, dy: -1 },
  { dx: -1, dy: 1 },
  { dx: -1, dy: -1 },
];

export const ALL_DIRS: readonly Vec2[] = [...ORTHOGONAL_DIRS, ...DIAGONAL_DIRS];

export const KNIGHT_OFFSETS: readonly Vec2[] = [
  { dx: 1, dy: 2 },
  { dx: 2, dy: 1 },
  { dx: 2, dy: -1 },
  { dx: 1, dy: -2 },
  { dx: -1, dy: -2 },
  { dx: -2, dy: -1 },
  { dx: -2, dy: 1 },
  { dx: -1, dy: 2 },
];

export function coordKey(c: Coord): string {
  return `${c.col},${c.row}`;
}

export function parseCoordKey(key: string): Coord {
  const parts = key.split(',');
  const col = Number(parts[0]);
  const row = Number(parts[1]);
  if (!Number.isInteger(col) || !Number.isInteger(row)) {
    throw new Error(`Invalid coord key: "${key}"`);
  }
  return { col, row };
}

export function coordsEqual(a: Coord, b: Coord): boolean {
  return a.col === b.col && a.row === b.row;
}

export function isInBounds(c: Coord, config: BoardConfig): boolean {
  return c.col >= 0 && c.col < config.cols && c.row >= 0 && c.row < config.rows;
}

export function addVec(c: Coord, v: Vec2): Coord {
  return { col: c.col + v.dx, row: c.row + v.dy };
}

export function manhattanDistance(a: Coord, b: Coord): number {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

export function chebyshevDistance(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
}

/**
 * Converts a 0-based board coordinate (0,0 = a1) into algebraic notation.
 * Supports boards up to 26 columns (a–z) and arbitrary row counts.
 */
export function toAlgebraic(c: Coord): string {
  if (c.col < 0 || c.col > 25) {
    throw new Error(`Column index out of algebraic range (0..25): ${c.col}`);
  }
  const file = String.fromCharCode(97 + c.col);
  return `${file}${c.row + 1}`;
}

/**
 * Parses algebraic notation (e.g. "a1", "f6", "h12") into a 0-based Coord.
 */
export function fromAlgebraic(notation: string): Coord {
  const match = /^([a-zA-Z])(\d+)$/.exec(notation.trim());
  if (!match || !match[1] || !match[2]) {
    throw new Error(`Invalid algebraic coordinate: "${notation}"`);
  }
  const col = match[1].toLowerCase().charCodeAt(0) - 97;
  const row = Number.parseInt(match[2], 10) - 1;
  if (row < 0) {
    throw new Error(`Row must be >= 1 in algebraic coordinate: "${notation}"`);
  }
  return { col, row };
}

/**
 * Wraps a coordinate modulo board dimensions for toroidal board physics.
 */
export function wrapCoord(c: Coord, config: BoardConfig): Coord {
  return {
    col: ((c.col % config.cols) + config.cols) % config.cols,
    row: ((c.row % config.rows) + config.rows) % config.rows,
  };
}

/**
 * Computes the horizontal mirror coordinate across the board's vertical midline.
 */
export function mirrorCoordHorizontal(c: Coord, config: BoardConfig): Coord {
  return {
    col: config.cols - 1 - c.col,
    row: c.row,
  };
}

/**
 * Computes the vertical mirror coordinate across the board's horizontal midline.
 */
export function mirrorCoordVertical(c: Coord, config: BoardConfig): Coord {
  return {
    col: c.col,
    row: config.rows - 1 - c.row,
  };
}

export interface BounceStepResult {
  readonly next: Coord;
  readonly dir: Vec2;
  readonly bounced: boolean;
}

/**
 * Advances one step from `current` in direction `dir`, reflecting off board
 * boundaries when the candidate step leaves the board. Corner impacts invert
 * both axes.
 */
export function stepWithBounce(current: Coord, dir: Vec2, config: BoardConfig): BounceStepResult {
  const candidate = addVec(current, dir);
  if (isInBounds(candidate, config)) {
    return { next: candidate, dir, bounced: false };
  }

  let nextDx = dir.dx;
  let nextDy = dir.dy;

  if (candidate.col < 0 || candidate.col >= config.cols) {
    nextDx = -dir.dx;
  }
  if (candidate.row < 0 || candidate.row >= config.rows) {
    nextDy = -dir.dy;
  }

  const reflectedDir: Vec2 = { dx: nextDx, dy: nextDy };
  const reflected = addVec(current, reflectedDir);

  // Degenerate 1-cell axis safeguard: stay put if still out of bounds.
  if (!isInBounds(reflected, config)) {
    return { next: current, dir: reflectedDir, bounced: true };
  }

  return { next: reflected, dir: reflectedDir, bounced: true };
}

/**
 * Normalizes a non-zero straight/diagonal delta to its unit step vector.
 * Returns null if the delta is not strictly orthogonal or diagonal.
 */
export function normalizeDirection(from: Coord, to: Coord): Vec2 | null {
  const dc = to.col - from.col;
  const dr = to.row - from.row;
  if (dc === 0 && dr === 0) return null;
  if (dc !== 0 && dr !== 0 && Math.abs(dc) !== Math.abs(dr)) return null;
  return { dx: Math.sign(dc), dy: Math.sign(dr) };
}

export function getAdjacentCoords(c: Coord, config: BoardConfig, includeDiagonals = true): Coord[] {
  const dirs = includeDiagonals ? ALL_DIRS : ORTHOGONAL_DIRS;
  const result: Coord[] = [];
  for (const d of dirs) {
    const next = addVec(c, d);
    if (isInBounds(next, config)) {
      result.push(next);
    }
  }
  return result;
}
