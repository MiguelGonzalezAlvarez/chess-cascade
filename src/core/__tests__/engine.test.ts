import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, createPiece, getPieceById } from '../board';
import {
  applyPromotion,
  clearMutations,
  computeEnemyTurn,
  destroyPieceWithHooks,
  executeEnemyTurn,
  executeMove,
  getLegalMoves,
  getRegisteredMutations,
  registerMutation,
  simulateMove,
} from '../engine';
import { nextRandom, nextRandomInt, pickRandom } from '../rng';
import type { GameState } from '../types';

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

afterEach(() => {
  clearMutations();
});

describe('architecture invariants', () => {
  it('ensures src/core/ has zero React, DOM, or Math.random dependencies', () => {
    const coreDir = fileURLToPath(new URL('..', import.meta.url));
    const files = readdirSync(coreDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(7);

    const forbiddenPatterns = [
      /from\s+['"]react['"]/,
      /from\s+['"]react-dom['"]/,
      /from\s+['"]lucide-react['"]/,
      /\bwindow\b/,
      /\bdocument\b/,
      /\bHTMLElement\b/,
      /\bAudioContext\b/,
      /\blocalStorage\b/,
      /\brequestAnimationFrame\b/,
      /\bMath\.random\s*\(/,
    ];

    for (const file of files) {
      const content = readFileSync(join(coreDir, file), 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(pattern.test(content), `${file} matched forbidden pattern ${pattern}`).toBe(false);
      }
    }
  });
});

describe('rng', () => {
  it('produces identical sequences from identical seeds', () => {
    const a1 = nextRandom(42);
    const a2 = nextRandom(a1.nextState);
    const b1 = nextRandom(42);
    const b2 = nextRandom(b1.nextState);
    expect(a1).toEqual(b1);
    expect(a2).toEqual(b2);
    expect(a1.value).toBeGreaterThanOrEqual(0);
    expect(a1.value).toBeLessThan(1);

    const intStep = nextRandomInt(123, 5, 10);
    expect(intStep.value).toBeGreaterThanOrEqual(5);
    expect(intStep.value).toBeLessThanOrEqual(10);

    const pick = pickRandom(123, ['alpha', 'beta', 'gamma'] as const);
    expect(['alpha', 'beta', 'gamma']).toContain(pick.value);
  });
});

describe('engine', () => {
  it('never mutates input state during simulateMove', () => {
    const state = deepFreeze(
      createInitialState({
        pieces: [
          createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
          createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 1, row: 0 }),
          createPiece({
            id: 'ep',
            kind: 'pawn',
            team: 'enemy',
            col: 1,
            row: 4,
            material: 'golden',
          }),
          createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
        ],
      }),
    ) as GameState;

    const move = getLegalMoves(state, 'pr').find((m) => m.to.col === 1 && m.to.row === 4);
    expect(move).toBeDefined();
    if (!move) return;

    const sim = simulateMove(state, move);
    expect(sim.isDryRun).toBe(true);
    expect(sim.capturedIds).toEqual(['ep']);
    expect(sim.previewState.gold).toBe(5);
    expect(state.gold).toBe(0);
    expect(getPieceById(state, 'ep')).toBeDefined();
    expect(getPieceById(state, 'pr')?.pos).toEqual({ col: 1, row: 0 });
  });

  it('dispatches mutation hooks in deterministic (priority, id) order', () => {
    const order: string[] = [];
    registerMutation({
      id: 'zeta',
      name: 'Zeta',
      description: 'priority 10',
      priority: 10,
      hooks: { onAfterMove: () => order.push('zeta') },
    });
    registerMutation({
      id: 'alpha',
      name: 'Alpha',
      description: 'priority 10 tie-break',
      priority: 10,
      hooks: { onAfterMove: () => order.push('alpha') },
    });
    registerMutation({
      id: 'first',
      name: 'First',
      description: 'priority 1',
      priority: 1,
      hooks: { onAfterMove: () => order.push('first') },
    });

    expect(getRegisteredMutations().map((m) => m.id)).toEqual(['first', 'alpha', 'zeta']);

    const state = createInitialState({
      activeMutations: ['zeta', 'alpha', 'first'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 1, row: 0 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const move = getLegalMoves(state, 'pr').find((m) => m.to.col === 1 && m.to.row === 2);
    expect(move).toBeDefined();
    if (!move) return;

    executeMove(state, move);
    expect(order).toEqual(['first', 'alpha', 'zeta']);
  });

  it('enforces maxEventsPerTurn and maxChainDepth safety caps', () => {
    registerMutation({
      id: 'spammer',
      name: 'Event Spammer',
      description: 'tries to emit infinite events',
      priority: 1,
      hooks: {
        onAfterMove: (ctx) => {
          for (let i = 0; i < 100; i++) {
            ctx.emit({
              type: 'MUTATION_TRIGGERED',
              mutationId: 'spammer',
              hook: 'onAfterMove',
              detail: `tick-${i}`,
            });
          }
        },
      },
    });

    const spamState = createInitialState({
      activeMutations: ['spammer'],
      safety: { maxEventsPerTurn: 12 },
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 1, row: 0 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const move = getLegalMoves(spamState, 'pr')[0];
    expect(move).toBeDefined();
    if (!move) return;
    const executed = executeMove(spamState, move);
    expect(executed.result.capReached).toBe(true);
    expect(
      executed.events.some((e) => e.type === 'CHAIN_CAP_REACHED' && e.limit === 'maxEventsPerTurn'),
    ).toBe(true);

    // Recursive destruction chain capped by maxChainDepth.
    clearMutations();
    registerMutation({
      id: 'recursive_bomb',
      name: 'Recursive Bomb',
      description: 're-triggers destruction recursively',
      priority: 1,
      hooks: {
        onPieceDestroyed: (ctx, _destroyed, _cause) => {
          const nextTarget = ctx.state.pieces.find((p) => p.team === 'enemy');
          if (nextTarget) {
            destroyPieceWithHooks(ctx, nextTarget.id, 'explosion', 'recursive_bomb');
          }
        },
      },
    });

    const enemies = Array.from({ length: 6 }, (_, i) =>
      createPiece({ id: `e${i}`, kind: 'pawn', team: 'enemy', col: i, row: 4 }),
    );
    const chainState = createInitialState({
      activeMutations: ['recursive_bomb'],
      safety: { maxChainDepth: 3, maxEventsPerTurn: 50 },
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 0, row: 1 }),
        ...enemies,
      ],
    });
    const capMove = getLegalMoves(chainState, 'pr').find((m) => m.to.col === 0 && m.to.row === 4);
    expect(capMove).toBeDefined();
    if (!capMove) return;
    const chainResult = executeMove(chainState, capMove);
    expect(
      chainResult.events.some((e) => e.type === 'CHAIN_CAP_REACHED' && e.limit === 'maxChainDepth'),
    ).toBe(true);
  });

  it('handles reinforced targets, pawn promotion, victory/defeat, and enemy AI', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 4 }),
        createPiece({
          id: 'er',
          kind: 'rook',
          team: 'enemy',
          col: 4,
          row: 4,
          material: 'reinforced',
        }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    // Advance pawn to final rank -> triggers awaiting_promotion.
    const promoMove = getLegalMoves(state, 'pp').find((m) => m.to.col === 2 && m.to.row === 5);
    expect(promoMove).toBeDefined();
    if (!promoMove) return;

    const promoResult = executeMove(state, promoMove);
    expect(promoResult.state.status).toBe('awaiting_promotion');
    expect(promoResult.events.some((e) => e.type === 'PROMOTION_REQUIRED')).toBe(true);

    const promoted = applyPromotion(promoResult.state, 'pp', 'crystal_queen');
    expect(promoted.state.status).toBe('playing');
    expect(getPieceById(promoted.state, 'pp')?.kind).toBe('crystal_queen');
    expect(promoted.events.some((e) => e.type === 'PROMOTION_APPLIED')).toBe(true);

    // Capturing enemy king triggers victory.
    const winMove = getLegalMoves(promoted.state, 'pp').find(
      (m) => m.to.col === 5 && m.to.row === 5,
    );
    expect(winMove).toBeDefined();
    if (!winMove) return;
    const winExec = executeMove(promoted.state, winMove);
    expect(winExec.state.status).toBe('victory');
    expect(winExec.events.some((e) => e.type === 'VICTORY')).toBe(true);

    // Enemy AI deterministically prioritizes capturing the player king.
    const aiState = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const intentA = computeEnemyTurn(aiState);
    const intentB = computeEnemyTurn(aiState);
    expect(intentA).toEqual(intentB);
    expect(intentA?.reason).toBe('capture_king');

    const enemyExec = executeEnemyTurn(aiState);
    expect(enemyExec.state.status).toBe('defeat');
    expect(enemyExec.events.some((e) => e.type === 'DEFEAT' && e.reason === 'king_lost')).toBe(
      true,
    );
  });

  it('requires two hits to destroy reinforced enemies and enforces out_of_moves defeat', () => {
    const state = createInitialState({
      movesRemaining: 1,
      roomObjective: 'clear_board',
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 0, row: 3 }),
        createPiece({
          id: 'er',
          kind: 'rook',
          team: 'enemy',
          col: 4,
          row: 3,
          material: 'reinforced',
        }),
      ],
    });

    const strike = getLegalMoves(state, 'pr').find((m) => m.to.col === 4 && m.to.row === 3);
    expect(strike).toBeDefined();
    if (!strike) return;

    const afterHit = executeMove(state, strike);
    // Reinforced enemy survives at HP 1, rook does not overwrite its square, and out_of_moves triggers defeat.
    expect(getPieceById(afterHit.state, 'er')?.hp).toBe(1);
    expect(getPieceById(afterHit.state, 'pr')?.pos).toEqual({ col: 0, row: 3 });
    expect(afterHit.state.status).toBe('defeat');
    expect(afterHit.events.some((e) => e.type === 'DEFEAT' && e.reason === 'out_of_moves')).toBe(
      true,
    );
  });

  it('does not trigger king_lost when a false_king is captured', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'fk', kind: 'false_king', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const enemyExec = executeEnemyTurn(state);
    expect(getPieceById(enemyExec.state, 'fk')).toBeUndefined();
    expect(enemyExec.state.status).toBe('playing');
  });
});
