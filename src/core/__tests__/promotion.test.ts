import { describe, expect, it } from 'vitest';
import { createInitialState, createPiece, getPieceAt, getPieceById, getTile } from '../board';
import {
  applyMutantPromotion,
  CRYSTAL_QUEEN_MAX_CAPTURES,
  getCrystalQueenCaptures,
  getCrystalQueenMaxCaptures,
  getPromotionOptions,
  handleCrystalQueenCaptureLimit,
  hasPawnReachedPromotionRank,
  PROMOTION_MUTANT_KINDS,
} from '../promotion';

describe('mutant promotions', () => {
  it('exposes the 3 mutant promotion options with localized metadata', () => {
    const options = getPromotionOptions();
    expect(options.map((o) => o.kind)).toEqual(PROMOTION_MUTANT_KINDS);
    expect(PROMOTION_MUTANT_KINDS).toEqual(['crystal_queen', 'electric_knight', 'false_king']);
    for (const option of options) {
      expect(option.name.length).toBeGreaterThan(0);
      expect(option.description.length).toBeGreaterThan(0);
      expect(option.symbol.length).toBeGreaterThan(0);
    }
    const crystal = options.find((o) => o.kind === 'crystal_queen');
    expect(crystal?.maxCaptures).toBe(CRYSTAL_QUEEN_MAX_CAPTURES);
  });

  it('detects when player or enemy pawns reach the promotion rank', () => {
    const config = { cols: 6, rows: 6 };
    expect(
      hasPawnReachedPromotionRank(
        createPiece({ id: 'p1', kind: 'pawn', team: 'player', col: 2, row: 5 }),
        config,
      ),
    ).toBe(true);
    expect(
      hasPawnReachedPromotionRank(
        createPiece({ id: 'p2', kind: 'pawn', team: 'player', col: 2, row: 4 }),
        config,
      ),
    ).toBe(false);
    expect(
      hasPawnReachedPromotionRank(
        createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 1, row: 0 }),
        config,
      ),
    ).toBe(true);
    expect(
      hasPawnReachedPromotionRank(
        createPiece({ id: 'r1', kind: 'rook', team: 'player', col: 1, row: 5 }),
        config,
      ),
    ).toBe(false);
  });

  it('promotes to crystal_queen with 2-capture limit and shatters after 2 captures', () => {
    const baseState = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const awaitingState = {
      ...baseState,
      status: 'awaiting_promotion' as const,
      pendingPromotion: {
        pieceId: 'pp',
        coord: { col: 2, row: 5 },
        options: PROMOTION_MUTANT_KINDS,
      },
    };

    const promoted = applyMutantPromotion(awaitingState, { col: 2, row: 5 }, 'crystal_queen');
    expect(promoted.state.status).toBe('playing');
    expect(promoted.state.pendingPromotion).toBeUndefined();
    expect(promoted.events).toEqual([
      {
        type: 'PROMOTION_APPLIED',
        pieceId: 'pp',
        fromKind: 'pawn',
        toKind: 'crystal_queen',
        at: { col: 2, row: 5 },
      },
    ]);

    const queen = getPieceById(promoted.state, 'pp');
    expect(queen?.kind).toBe('crystal_queen');
    if (!queen) return;
    expect(getCrystalQueenMaxCaptures(queen)).toBe(2);
    expect(getCrystalQueenCaptures(queen)).toBe(0);

    // First capture increments counter but keeps the Crystal Queen alive.
    const afterOne = handleCrystalQueenCaptureLimit(promoted.state, 'pp');
    expect(afterOne.shattered).toBe(false);
    expect(afterOne.capturesMade).toBe(1);
    expect(afterOne.events).toHaveLength(0);
    expect(getPieceById(afterOne.state, 'pp')).toBeDefined();

    // Second capture shatters the Crystal Queen cleanly.
    const afterTwo = handleCrystalQueenCaptureLimit(afterOne.state, 'pp');
    expect(afterTwo.shattered).toBe(true);
    expect(afterTwo.capturesMade).toBe(2);
    expect(getPieceById(afterTwo.state, 'pp')).toBeUndefined();
    expect(afterTwo.events).toEqual([
      {
        type: 'PIECE_DESTROYED',
        pieceId: 'pp',
        kind: 'crystal_queen',
        team: 'player',
        at: { col: 2, row: 5 },
        cause: 'effect',
      },
    ]);
  });

  it('promotes to electric_knight and immediately electrifies orthogonal adjacent tiles', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const result = applyMutantPromotion(state, { col: 2, row: 5 }, 'electric_knight');
    expect(getPieceById(result.state, 'pp')?.kind).toBe('electric_knight');

    // Edge square (2,5) has 3 in-bounds orthogonal neighbors: (3,5), (1,5), (2,4).
    const neighbors = [
      { col: 3, row: 5 },
      { col: 1, row: 5 },
      { col: 2, row: 4 },
    ];
    for (const coord of neighbors) {
      expect(getTile(result.state, coord).kind).toBe('electrified');
    }
    expect(getTile(result.state, { col: 1, row: 4 }).kind).toBe('normal');

    const tileEvents = result.events.filter((e) => e.type === 'TILE_MODIFIED');
    expect(tileEvents).toHaveLength(3);
  });

  it('promotes to false_king and safely pulls/taunts nearby enemies', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 5 }),
        createPiece({ id: 'e_pull', kind: 'pawn', team: 'enemy', col: 4, row: 5 }),
        createPiece({ id: 'e_adj', kind: 'pawn', team: 'enemy', col: 2, row: 4 }),
        createPiece({ id: 'e_far', kind: 'king', team: 'enemy', col: 5, row: 0 }),
      ],
    });

    const result = applyMutantPromotion(state, { col: 2, row: 5 }, 'false_king');
    expect(getPieceById(result.state, 'pp')?.kind).toBe('false_king');
    // Enemy at (4,5) pulled 1 step closer to (3,5).
    expect(getPieceAt(result.state, { col: 3, row: 5 })?.id).toBe('e_pull');
    expect(getPieceById(result.state, 'e_pull')?.tags).toContain('taunted');
    // Already-adjacent enemy stays put and gets taunted.
    expect(getPieceById(result.state, 'e_adj')?.pos).toEqual({ col: 2, row: 4 });
    expect(getPieceById(result.state, 'e_adj')?.tags).toContain('taunted');
    // Far enemy untouched.
    expect(getPieceById(result.state, 'e_far')?.pos).toEqual({ col: 5, row: 0 });
    expect(result.events.some((e) => e.type === 'PIECE_PUSHED' && e.pieceId === 'e_pull')).toBe(
      true,
    );
    // Original state unchanged.
    expect(getPieceAt(state, { col: 4, row: 5 })?.id).toBe('e_pull');
  });
});
