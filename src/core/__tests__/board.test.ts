import { describe, expect, it } from 'vitest';
import {
  cloneState,
  createInitialState,
  createPiece,
  getPieceAt,
  getPieceById,
  getPieces,
  getTile,
  isOccupied,
  movePiece,
  placePiece,
  removePiece,
  setTile,
  updatePiece,
} from '../board';

describe('board', () => {
  it('creates a valid 6x6 state by default and enforces invariants', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    expect(state.config).toEqual({ cols: 6, rows: 6 });
    expect(getPieceAt(state, { col: 0, row: 0 })?.id).toBe('pk');
    expect(getPieceAt(state, { col: 2, row: 2 })).toBeNull();
    expect(isOccupied(state, { col: 5, row: 5 })).toBe(true);
    expect(getPieces(state, { team: 'enemy' })).toHaveLength(1);
    expect(getPieceById(state, 'pk')?.kind).toBe('king');

    // Duplicate ids rejected.
    expect(() =>
      createInitialState({
        pieces: [
          createPiece({ id: 'dup', kind: 'pawn', team: 'player', col: 0, row: 0 }),
          createPiece({ id: 'dup', kind: 'rook', team: 'enemy', col: 1, row: 1 }),
        ],
      }),
    ).toThrow();

    // Out-of-bounds piece rejected.
    expect(() =>
      createInitialState({
        pieces: [createPiece({ id: 'oob', kind: 'king', team: 'player', col: 6, row: 0 })],
      }),
    ).toThrow();

    // Collision rejected.
    expect(() =>
      createInitialState({
        pieces: [
          createPiece({ id: 'a', kind: 'pawn', team: 'player', col: 1, row: 1 }),
          createPiece({ id: 'b', kind: 'rook', team: 'enemy', col: 1, row: 1 }),
        ],
      }),
    ).toThrow();
  });

  it('supports immutable piece placement, movement, update, and removal', () => {
    const initial = createInitialState({
      pieces: [createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 0, row: 0 })],
    });

    const placed = placePiece(
      initial,
      createPiece({
        id: 'ep',
        kind: 'pawn',
        team: 'enemy',
        col: 2,
        row: 2,
        material: 'reinforced',
      }),
    );
    expect(initial.pieces).toHaveLength(1);
    expect(placed.pieces).toHaveLength(2);
    expect(getPieceById(placed, 'ep')?.hp).toBe(2);

    const moved = movePiece(placed, 'pr', { col: 0, row: 3 });
    expect(getPieceAt(placed, { col: 0, row: 0 })?.id).toBe('pr');
    expect(getPieceAt(moved, { col: 0, row: 0 })).toBeNull();
    expect(getPieceAt(moved, { col: 0, row: 3 })?.hasMoved).toBe(true);

    const updated = updatePiece(moved, 'ep', { material: 'golden', hp: 1 });
    expect(getPieceById(updated, 'ep')?.material).toBe('golden');
    expect(getPieceById(moved, 'ep')?.material).toBe('reinforced');

    const removed = removePiece(updated, 'ep');
    expect(getPieceById(removed, 'ep')).toBeUndefined();
    expect(isOccupied(removed, { col: 2, row: 2 })).toBe(false);
  });

  it('manages tile states immutably and clones state cleanly', () => {
    const initial = createInitialState({
      pieces: [createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 })],
    });
    expect(getTile(initial, { col: 1, row: 1 }).kind).toBe('normal');

    const withTile = setTile(initial, {
      coord: { col: 1, row: 1 },
      kind: 'trampoline',
      charges: 2,
    });
    expect(getTile(initial, { col: 1, row: 1 }).kind).toBe('normal');
    expect(getTile(withTile, { col: 1, row: 1 }).kind).toBe('trampoline');

    const cleared = setTile(withTile, { coord: { col: 1, row: 1 }, kind: 'normal' });
    expect(Object.keys(cleared.tiles)).toHaveLength(0);

    const copy = cloneState(withTile);
    expect(copy).toEqual(withTile);
    expect(copy).not.toBe(withTile);
    expect(copy.pieces).not.toBe(withTile.pieces);
    expect(copy.tiles).not.toBe(withTile.tiles);
  });
});
