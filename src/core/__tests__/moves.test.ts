import { describe, expect, it } from 'vitest';
import { createInitialState, createPiece } from '../board';
import { getLegalMovesForPiece, traceRayMoves } from '../moves';

describe('moves', () => {
  it('generates standard rook, knight, pawn, and mutant piece moves', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'pn', kind: 'electric_knight', team: 'player', col: 3, row: 3 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 1, row: 1 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 2, row: 4 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const rookMoves = getLegalMovesForPiece(state, 'pr');
    // Up stops at (2,4) capture, down to (2,0), left to (0,2), right to (5,2) = 2+2+2+3 = 9
    expect(rookMoves).toHaveLength(9);
    expect(
      rookMoves.some((m) => m.to.col === 2 && m.to.row === 4 && m.captureIds.includes('ep')),
    ).toBe(true);

    const knightMoves = getLegalMovesForPiece(state, 'pn');
    expect(knightMoves.every((m) => m.path[0]?.kind === 'jump')).toBe(true);
    expect(knightMoves.every((m) => m.tags?.includes('electric'))).toBe(true);

    const pawnMoves = getLegalMovesForPiece(state, 'pp');
    // From row 1, pawn can advance 1 or 2 squares.
    expect(pawnMoves.map((m) => m.to)).toEqual([
      { col: 1, row: 2 },
      { col: 1, row: 3 },
    ]);
  });

  it('allows ghost_pawn to phase through a blocking piece', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'gp', kind: 'ghost_pawn', team: 'player', col: 2, row: 1 }),
        createPiece({ id: 'block', kind: 'pawn', team: 'enemy', col: 2, row: 2 }),
      ],
    });

    const moves = getLegalMovesForPiece(state, 'gp');
    expect(moves.some((m) => m.to.col === 2 && m.to.row === 3)).toBe(true);
    expect(moves.find((m) => m.to.col === 2 && m.to.row === 3)?.path[0]?.kind).toBe('pierce');
  });

  it('supports ray bounces, bounce caps, X-ray piercing, and toroidal wrap', () => {
    const bounceBishop = createPiece({ id: 'pb', kind: 'bishop', team: 'player', col: 4, row: 2 });
    const bounceState = createInitialState({
      pieces: [bounceBishop],
    });
    const bounced = traceRayMoves(
      bounceState,
      bounceBishop,
      { dx: 1, dy: 1 },
      { maxBounces: 2, pierceCount: 0, toroidal: false, passThroughAllies: false },
    );
    expect(bounced.some((m) => m.bounces === 1)).toBe(true);
    expect(bounced.some((m) => m.bounces === 2)).toBe(true);
    expect(bounced.every((m) => m.bounces <= 2)).toBe(true);

    // X-ray pierce cuts through e1 to hit e2.
    const pierceRook = createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 0, row: 2 });
    const pierceState = createInitialState({
      pieces: [
        pierceRook,
        createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 2, row: 2 }),
        createPiece({ id: 'e2', kind: 'pawn', team: 'enemy', col: 4, row: 2 }),
      ],
    });
    const pierced = traceRayMoves(
      pierceState,
      pierceRook,
      { dx: 1, dy: 0 },
      { maxBounces: 0, pierceCount: 1, toroidal: false, passThroughAllies: false },
    );
    const hitE2 = pierced.find((m) => m.to.col === 4 && m.to.row === 2);
    expect(hitE2).toBeDefined();
    expect(hitE2?.pierceIds).toEqual(['e1']);
    expect(hitE2?.captureIds).toEqual(['e1', 'e2']);

    // Toroidal board wraps across edges even when the direct path is blocked.
    const toroidalState = createInitialState({
      activeBosses: ['toroidal'],
      pieces: [
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 5, row: 3 }),
        createPiece({ id: 'blocker', kind: 'pawn', team: 'player', col: 3, row: 3 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 0, row: 3 }),
      ],
    });
    const wrapped = getLegalMovesForPiece(toroidalState, 'pr');
    const wrapCapture = wrapped.find((m) => m.to.col === 0 && m.to.row === 3);
    expect(wrapCapture?.wraps).toBe(1);
    expect(wrapCapture?.path[0]).toEqual({
      from: { col: 5, row: 3 },
      to: { col: 0, row: 3 },
      kind: 'wrap',
    });
    expect(wrapCapture?.captureIds).toEqual(['ep']);
  });
});
