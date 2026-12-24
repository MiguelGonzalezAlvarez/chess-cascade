import { describe, expect, it } from 'vitest';
import {
  addVec,
  chebyshevDistance,
  coordKey,
  coordsEqual,
  fromAlgebraic,
  getAdjacentCoords,
  isInBounds,
  manhattanDistance,
  mirrorCoordHorizontal,
  mirrorCoordVertical,
  normalizeDirection,
  parseCoordKey,
  stepWithBounce,
  toAlgebraic,
  wrapCoord,
} from '../coords';
import type { BoardConfig } from '../types';

const BOARD_6X6: BoardConfig = { cols: 6, rows: 6 };
const BOARD_8X10: BoardConfig = { cols: 8, rows: 10 };

describe('coords', () => {
  it('converts coordinates to and from algebraic notation across board sizes', () => {
    expect(toAlgebraic({ col: 0, row: 0 })).toBe('a1');
    expect(toAlgebraic({ col: 5, row: 5 })).toBe('f6');
    expect(toAlgebraic({ col: 7, row: 9 })).toBe('h10');

    expect(fromAlgebraic('a1')).toEqual({ col: 0, row: 0 });
    expect(fromAlgebraic('F6')).toEqual({ col: 5, row: 5 });
    expect(fromAlgebraic('h10')).toEqual({ col: 7, row: 9 });

    expect(() => toAlgebraic({ col: 26, row: 0 })).toThrow();
    expect(() => fromAlgebraic('invalid')).toThrow();
    expect(() => fromAlgebraic('a0')).toThrow();
  });

  it('handles coord keys, equality, bounds, and vector arithmetic', () => {
    const a = { col: 2, row: 4 };
    const b = { col: 2, row: 4 };
    expect(coordKey(a)).toBe('2,4');
    expect(parseCoordKey('2,4')).toEqual(a);
    expect(() => parseCoordKey('x,y')).toThrow();
    expect(coordsEqual(a, b)).toBe(true);
    expect(addVec(a, { dx: 1, dy: -2 })).toEqual({ col: 3, row: 2 });

    expect(isInBounds({ col: 5, row: 5 }, BOARD_6X6)).toBe(true);
    expect(isInBounds({ col: 6, row: 5 }, BOARD_6X6)).toBe(false);
    expect(isInBounds({ col: 7, row: 9 }, BOARD_8X10)).toBe(true);
    expect(isInBounds({ col: -1, row: 0 }, BOARD_8X10)).toBe(false);
  });

  it('computes Manhattan and Chebyshev distances and normalized directions', () => {
    expect(manhattanDistance({ col: 0, row: 0 }, { col: 3, row: 4 })).toBe(7);
    expect(chebyshevDistance({ col: 0, row: 0 }, { col: 3, row: 4 })).toBe(4);
    expect(normalizeDirection({ col: 1, row: 1 }, { col: 4, row: 4 })).toEqual({ dx: 1, dy: 1 });
    expect(normalizeDirection({ col: 2, row: 5 }, { col: 2, row: 1 })).toEqual({ dx: 0, dy: -1 });
    expect(normalizeDirection({ col: 0, row: 0 }, { col: 1, row: 2 })).toBeNull();
    expect(normalizeDirection({ col: 2, row: 2 }, { col: 2, row: 2 })).toBeNull();
  });

  it('wraps coordinates toroidally and mirrors across axes', () => {
    expect(wrapCoord({ col: -1, row: 6 }, BOARD_6X6)).toEqual({ col: 5, row: 0 });
    expect(wrapCoord({ col: 8, row: -2 }, BOARD_6X6)).toEqual({ col: 2, row: 4 });
    expect(mirrorCoordHorizontal({ col: 0, row: 2 }, BOARD_6X6)).toEqual({ col: 5, row: 2 });
    expect(mirrorCoordVertical({ col: 1, row: 0 }, BOARD_6X6)).toEqual({ col: 1, row: 5 });
  });

  it('reflects rays cleanly off walls and corners', () => {
    // East wall bounce.
    expect(stepWithBounce({ col: 5, row: 2 }, { dx: 1, dy: 1 }, BOARD_6X6)).toEqual({
      next: { col: 4, row: 3 },
      dir: { dx: -1, dy: 1 },
      bounced: true,
    });
    // Corner bounce flips both axes.
    expect(stepWithBounce({ col: 5, row: 5 }, { dx: 1, dy: 1 }, BOARD_6X6)).toEqual({
      next: { col: 4, row: 4 },
      dir: { dx: -1, dy: -1 },
      bounced: true,
    });
    // Interior step does not bounce.
    expect(stepWithBounce({ col: 2, row: 2 }, { dx: 0, dy: 1 }, BOARD_6X6)).toEqual({
      next: { col: 2, row: 3 },
      dir: { dx: 0, dy: 1 },
      bounced: false,
    });
  });

  it('returns bounded adjacent coordinates', () => {
    expect(getAdjacentCoords({ col: 0, row: 0 }, BOARD_6X6, true)).toHaveLength(3);
    expect(getAdjacentCoords({ col: 0, row: 0 }, BOARD_6X6, false)).toHaveLength(2);
    expect(getAdjacentCoords({ col: 2, row: 2 }, BOARD_6X6, true)).toHaveLength(8);
  });
});
