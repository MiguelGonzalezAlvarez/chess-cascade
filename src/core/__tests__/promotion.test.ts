import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, createPiece, getPieceAt, getPieceById, getTile } from '../board';
import { applyLateralGravity } from '../bosses';
import { clearMutations, executeMove, getLegalMoves, registerMutation } from '../engine';
import { createXrayMutation } from '../mutations';
import { pistonMutation } from '../mutations/piston';
import {
  applyMutantPromotion,
  CRYSTAL_QUEEN_MAX_CAPTURES,
  getCrystalQueenCaptures,
  getCrystalQueenMaxCaptures,
  getPromotionOptions,
  handleCrystalQueenCaptureLimit,
  hasPawnReachedPromotionRank,
  PROMOTION_MUTANT_KINDS,
  triggerMutantArrivalEffects,
} from '../promotion';
import type { GameEvent, HookContext } from '../types';

afterEach(() => {
  clearMutations();
});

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

  it('shatters crystal_queen on a multi-kill X-ray move counting all captures', () => {
    registerMutation(createXrayMutation(1));
    const state = createInitialState({
      activeMutations: ['xray'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 5 }),
        createPiece({
          id: 'cq',
          kind: 'crystal_queen',
          team: 'player',
          col: 0,
          row: 2,
          tags: ['crystal_queen', 'maxCaptures:2', 'capturesMade:0'],
        }),
        createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 2, row: 2 }),
        createPiece({ id: 'e2', kind: 'pawn', team: 'enemy', col: 4, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const move = getLegalMoves(state, 'cq').find((m) => m.to.col === 4 && m.to.row === 2);
    expect(move).toBeDefined();
    expect(move?.captureIds).toHaveLength(2);
    if (!move) return;

    const result = executeMove(state, move);
    expect(getPieceById(result.state, 'e1')).toBeUndefined();
    expect(getPieceById(result.state, 'e2')).toBeUndefined();
    expect(getPieceById(result.state, 'cq')).toBeUndefined();
    expect(
      result.events.some(
        (e) => e.type === 'PIECE_DESTROYED' && e.pieceId === 'cq' && e.cause === 'effect',
      ),
    ).toBe(true);
  });

  it('triggers electric_knight zap field when pushed by trampoline or piston', () => {
    // Trampoline push: electric_knight moves (1,0) -> (2,2) trampoline, pushed to (3,3).
    const trampState = createInitialState({
      tiles: [{ coord: { col: 2, row: 2 }, kind: 'trampoline' }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 5 }),
        createPiece({ id: 'ekn', kind: 'electric_knight', team: 'player', col: 1, row: 0 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const trampMove = getLegalMoves(trampState, 'ekn').find(
      (m) => m.to.col === 2 && m.to.row === 2,
    );
    expect(trampMove).toBeDefined();
    if (!trampMove) return;

    const trampExec = executeMove(trampState, trampMove);
    expect(getPieceById(trampExec.state, 'ekn')?.pos).toEqual({ col: 3, row: 3 });
    expect(getTile(trampExec.state, { col: 2, row: 3 }).kind).toBe('electrified');
    expect(getTile(trampExec.state, { col: 4, row: 3 }).kind).toBe('electrified');
    expect(getTile(trampExec.state, { col: 3, row: 2 }).kind).toBe('electrified');
    expect(getTile(trampExec.state, { col: 3, row: 4 }).kind).toBe('electrified');

    // Piston push: pawn captures diagonally on column 2, pushing electric_knight (2,1) -> (2,2).
    registerMutation(pistonMutation);
    const pistonState = createInitialState({
      activeMutations: ['piston'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 1, row: 2 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 2, row: 3 }),
        createPiece({ id: 'ekn', kind: 'electric_knight', team: 'player', col: 2, row: 1 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const pistonMove = getLegalMoves(pistonState, 'pp').find(
      (m) => m.to.col === 2 && m.to.row === 3,
    );
    expect(pistonMove).toBeDefined();
    if (!pistonMove) return;

    const pistonExec = executeMove(pistonState, pistonMove);
    expect(getPieceById(pistonExec.state, 'ekn')?.pos).toEqual({ col: 2, row: 2 });
    expect(getTile(pistonExec.state, { col: 1, row: 2 }).kind).toBe('electrified');
    expect(getTile(pistonExec.state, { col: 3, row: 2 }).kind).toBe('electrified');
  });

  it('triggers false_king taunt pull when slid by lateral_gravity', () => {
    const state = createInitialState({
      activeBosses: ['lateral_gravity_right'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'fk', kind: 'false_king', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'e_pull', kind: 'pawn', team: 'enemy', col: 5, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const events: GameEvent[] = [];
    const ctx: HookContext = {
      state,
      events,
      chainDepth: 0,
      emit: (ev) => {
        events.push(ev);
        return true;
      },
      nextRandom: () => 0.5,
      isDryRun: false,
    };

    // false_king slides (2,2)->(3,2); e_pull stays at col 5 (dist 2 -> pulled to 4,2).
    applyLateralGravity(ctx, 'right');
    expect(getPieceById(ctx.state, 'fk')?.pos).toEqual({ col: 3, row: 2 });
    const pulled = getPieceById(ctx.state, 'e_pull');
    expect(pulled?.pos).toEqual({ col: 4, row: 2 });
    expect(pulled?.tags).toContain('taunted');
    expect(
      events.some(
        (e) => e.type === 'PIECE_PUSHED' && e.pieceId === 'e_pull' && e.sourceId === 'fk',
      ),
    ).toBe(true);
  });

  it('respects maxChainDepth safety cap when triggering mutant arrival effects', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'ekn', kind: 'electric_knight', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const events: GameEvent[] = [];
    const ctx: HookContext = {
      state,
      events,
      chainDepth: state.safety.maxChainDepth,
      emit: (ev) => {
        events.push(ev);
        return true;
      },
      nextRandom: () => 0.5,
      isDryRun: false,
    };

    triggerMutantArrivalEffects(ctx, 'ekn', { col: 2, row: 2 });
    expect(events).toEqual([
      {
        type: 'CHAIN_CAP_REACHED',
        limit: 'maxChainDepth',
        value: state.safety.maxChainDepth,
      },
    ]);
    expect(getTile(ctx.state, { col: 2, row: 3 }).kind).toBe('normal');
  });
});
