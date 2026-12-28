import { describe, expect, it } from 'vitest';
import { createInitialState, createPiece } from '../board';
import { coordKey } from '../coords';
import { INHERITED_ROOK_VECTORS_TAG } from '../moves';
import { computeThreatMap, detectPins, getCheckingPieces, isKingInCheck } from '../threats';

describe('threats', () => {
  it('computes threat maps and detects checks on true kings only', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 3, row: 0 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 3, row: 5 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 2, row: 2 }),
      ],
    });

    const playerThreats = computeThreatMap(state, 'player');
    expect(playerThreats.attackedByCoord[coordKey({ col: 3, row: 5 })]).toContain('pr');
    expect(isKingInCheck(state, 'enemy')).toBe(true);
    expect(getCheckingPieces(state, 'enemy').map((p) => p.id)).toEqual(['pr']);

    const enemyThreats = computeThreatMap(state, 'enemy');
    expect(enemyThreats.attackedByCoord[coordKey({ col: 1, row: 1 })]).toContain('ep');
    expect(enemyThreats.attackedByCoord[coordKey({ col: 3, row: 1 })]).toContain('ep');

    // false_king does not trigger fatal king check.
    const falseKingState = createInitialState({
      pieces: [
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 3, row: 0 }),
        createPiece({ id: 'fk', kind: 'false_king', team: 'enemy', col: 3, row: 5 }),
      ],
    });
    expect(isKingInCheck(falseKingState, 'enemy')).toBe(false);
  });

  it('detects orthogonal and diagonal pins accurately', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pq', kind: 'queen', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'ep', kind: 'knight', team: 'enemy', col: 2, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 4, row: 4 }),
      ],
    });

    const pins = detectPins(state, 'player');
    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({
      pinnerId: 'pq',
      pinnedId: 'ep',
      targetId: 'ek',
      direction: { dx: 1, dy: 1 },
    });
    expect(pins[0]?.lineCoords).toHaveLength(5);

    // Friendly piece between attacker and enemy breaks the pin.
    const unpinned = createInitialState({
      pieces: [
        createPiece({ id: 'pq', kind: 'queen', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'blocker', kind: 'pawn', team: 'player', col: 1, row: 1 }),
        createPiece({ id: 'ep', kind: 'knight', team: 'enemy', col: 2, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 4, row: 4 }),
      ],
    });
    expect(detectPins(unpinned, 'player')).toHaveLength(0);
  });

  it('detects orthogonal pins projected by vengeance-upgraded bishops', () => {
    const state = createInitialState({
      pieces: [
        createPiece({
          id: 'pb',
          kind: 'bishop',
          team: 'player',
          col: 0,
          row: 2,
          tags: [INHERITED_ROOK_VECTORS_TAG],
        }),
        createPiece({ id: 'en', kind: 'knight', team: 'enemy', col: 2, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 2 }),
      ],
    });

    const pins = detectPins(state, 'player');
    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({
      pinnerId: 'pb',
      pinnedId: 'en',
      targetId: 'ek',
      direction: { dx: 1, dy: 0 },
    });

    // Standard bishop without the vengeance tag does not project orthogonal pins.
    const plainState = createInitialState({
      pieces: [
        createPiece({ id: 'pb', kind: 'bishop', team: 'player', col: 0, row: 2 }),
        createPiece({ id: 'en', kind: 'knight', team: 'enemy', col: 2, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 2 }),
      ],
    });
    expect(detectPins(plainState, 'player')).toHaveLength(0);
  });
});
