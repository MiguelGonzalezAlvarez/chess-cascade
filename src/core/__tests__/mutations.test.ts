import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, createPiece, getPieceById } from '../board';
import {
  clearMutations,
  executeEnemyTurn,
  executeMove,
  getLegalMoves,
  getRegisteredMutations,
  registerMutation,
  simulateMove,
} from '../engine';
import {
  BILLIARD_MAX_BOUNCES,
  CHARGED_PIN_TAG,
  createBilliardMutation,
  createXrayMutation,
  INHERITED_ROOK_VECTORS_TAG,
  registerCoreMutations,
} from '../mutations';
import { hasPieceTag } from '../tiles';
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

function collectTsFilesRecursive(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === '__tests__') continue;
      results.push(...collectTsFilesRecursive(full));
    } else if (entry.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

afterEach(() => {
  clearMutations();
});

describe('core purity across subdirectories', () => {
  it('ensures src/core/ (including mutations, tiles, bosses) has zero React/DOM/Math.random usage', () => {
    const coreDir = fileURLToPath(new URL('..', import.meta.url));
    const files = collectTsFilesRecursive(coreDir);
    expect(files.length).toBeGreaterThanOrEqual(14);

    const forbidden = [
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
      const content = readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        expect(pattern.test(content), `${file} matched forbidden pattern ${pattern}`).toBe(false);
      }
    }
  });
});

describe('mutation lifecycle & core registry (#18)', () => {
  it('registers all 5 core mutations sorted deterministically by (priority, id)', () => {
    registerCoreMutations();
    expect(getRegisteredMutations().map((m) => m.id)).toEqual([
      'billiard',
      'xray',
      'piston',
      'pin_bomb',
      'vengeance',
    ]);
  });

  it('invokes lifecycle hooks including onBeforeMove, onCapture, onAfterMove, onCheck, and onTurnEnd', () => {
    const log: string[] = [];
    registerMutation({
      id: 'tracker',
      name: 'Tracker',
      description: 'tracks hooks',
      priority: 1,
      hooks: {
        onCalculateLegalMoves: () => {
          if (!log.includes('calc')) log.push('calc');
        },
        onBeforeMove: () => {
          log.push('before');
          return undefined;
        },
        onCapture: () => {
          log.push('capture');
        },
        onPieceDestroyed: () => {
          log.push('destroyed');
        },
        onAfterMove: () => {
          log.push('after');
        },
        onCheck: () => {
          log.push('check');
        },
        onTurnEnd: () => {
          log.push('turnEnd');
        },
      },
    });

    const state = createInitialState({
      activeMutations: ['tracker'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 1, row: 1 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 1, row: 4 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 4 }),
      ],
    });

    const move = getLegalMoves(state, 'pr').find((m) => m.to.col === 1 && m.to.row === 4);
    expect(move).toBeDefined();
    if (!move) return;

    const res = executeMove(state, move);
    expect(log).toEqual(['calc', 'before', 'capture', 'destroyed', 'after', 'check']);

    executeEnemyTurn(res.state);
    expect(log).toContain('turnEnd');
  });
});

describe('Billar — Rebote en Bordes (#19)', () => {
  it('reflects bishop rays off board edges, emits BOUNCE events, and respects maxBounces cap', () => {
    registerCoreMutations();
    const state = createInitialState({
      activeMutations: ['billiard'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pb', kind: 'bishop', team: 'player', col: 3, row: 2 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 4, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 0, row: 5 }),
      ],
    });

    const moves = getLegalMoves(state, 'pb');
    const bounceCapture = moves.find((m) => m.bounces >= 1 && m.captureIds.includes('ep'));
    expect(bounceCapture).toBeDefined();
    if (!bounceCapture) return;

    expect(bounceCapture.path.some((seg) => seg.kind === 'bounce')).toBe(true);
    expect(moves.every((m) => m.bounces <= BILLIARD_MAX_BOUNCES)).toBe(true);

    const exec = executeMove(state, bounceCapture);
    expect(exec.events.some((e) => e.type === 'BOUNCE')).toBe(true);
    expect(
      exec.events.some((e) => e.type === 'MUTATION_TRIGGERED' && e.mutationId === 'billiard'),
    ).toBe(true);
    expect(getPieceById(exec.state, 'ep')).toBeUndefined();
  });

  it('clamps custom billiard bounce count to state.safety.maxBounces', () => {
    registerMutation(createBilliardMutation(50));
    const state = createInitialState({
      activeMutations: ['billiard'],
      safety: { maxBounces: 1 },
      pieces: [createPiece({ id: 'pb', kind: 'bishop', team: 'player', col: 4, row: 2 })],
    });

    const moves = getLegalMoves(state, 'pb');
    expect(moves.every((m) => m.bounces <= 1)).toBe(true);
  });
});

describe('Rayos X — Ataque de Eco (#20) + combined Billar', () => {
  it('pierces through an enemy piece and captures both in a single move', () => {
    registerCoreMutations();
    const state = createInitialState({
      activeMutations: ['xray'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 0, row: 2 }),
        createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 2, row: 2 }),
        createPiece({ id: 'e2', kind: 'pawn', team: 'enemy', col: 4, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const move = getLegalMoves(state, 'pr').find((m) => m.to.col === 4 && m.to.row === 2);
    expect(move).toBeDefined();
    if (!move) return;
    expect(move.pierceIds).toEqual(['e1']);
    expect(move.path.some((seg) => seg.kind === 'pierce')).toBe(true);

    const exec = executeMove(state, move);
    expect(exec.events.some((e) => e.type === 'PIERCE' && e.targetId === 'e1')).toBe(true);
    expect(exec.events.some((e) => e.type === 'CAPTURE' && e.targetId === 'e2')).toBe(true);
    expect(
      exec.events.some((e) => e.type === 'MUTATION_TRIGGERED' && e.mutationId === 'xray'),
    ).toBe(true);
    expect(getPieceById(exec.state, 'e1')).toBeUndefined();
    expect(getPieceById(exec.state, 'e2')).toBeUndefined();
  });

  it('combines Billar + Rayos X cleanly to bounce off a wall and pierce through multiple enemies', () => {
    registerCoreMutations();
    const state = createInitialState({
      activeMutations: ['billiard', 'xray'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        // Bishop at (3,2) goes NE -> (4,3) -> (5,4) -> bounce NW (4,5) -> bounce SW (3,4) -> (2,3) -> (1,2)
        createPiece({ id: 'pb', kind: 'bishop', team: 'player', col: 3, row: 2 }),
        createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 4, row: 3 }),
        createPiece({ id: 'e2', kind: 'pawn', team: 'enemy', col: 3, row: 4 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 0, row: 5 }),
      ],
    });

    const combo = getLegalMoves(state, 'pb').find(
      (m) => m.bounces >= 1 && m.pierceIds.includes('e1') && m.to.col === 3 && m.to.row === 4,
    );
    expect(combo).toBeDefined();
    if (!combo) return;

    const frozen = deepFreeze(state) as GameState;
    const sim = simulateMove(frozen, combo);
    expect(sim.isDryRun).toBe(true);
    expect(sim.events.some((e) => e.type === 'BOUNCE')).toBe(true);
    expect(sim.events.some((e) => e.type === 'PIERCE' && e.targetId === 'e1')).toBe(true);
    expect(getPieceById(sim.previewState, 'e1')).toBeUndefined();
    expect(getPieceById(sim.previewState, 'e2')).toBeUndefined();
    // Original deep-frozen state untouched.
    expect(getPieceById(state, 'e1')).toBeDefined();
    expect(getPieceById(state, 'e2')).toBeDefined();
  });

  it('supports configurable pierce count via createXrayMutation', () => {
    registerMutation(createXrayMutation(2));
    const state = createInitialState({
      activeMutations: ['xray'],
      pieces: [
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 0, row: 3 }),
        createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 1, row: 3 }),
        createPiece({ id: 'e2', kind: 'pawn', team: 'enemy', col: 2, row: 3 }),
        createPiece({ id: 'e3', kind: 'pawn', team: 'enemy', col: 3, row: 3 }),
      ],
    });

    const hitAll = getLegalMoves(state, 'pr').find((m) => m.to.col === 3 && m.to.row === 3);
    expect(hitAll?.pierceIds).toEqual(['e1', 'e2']);
    expect(hitAll?.captureIds).toEqual(['e1', 'e2', 'e3']);
  });

  it('scales billiard bounces when stacked (1 stack < 2 stacks), clamps to safety.maxBounces, and matches simulateMove/executeMove', () => {
    registerCoreMutations();
    const basePieces = [
      createPiece({ id: 'pk', kind: 'king', team: 'player', col: 2, row: 1 }),
      createPiece({ id: 'pb', kind: 'bishop', team: 'player', col: 3, row: 2 }),
      createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 6, row: 5 }),
    ];

    const oneStack = createInitialState({
      config: { cols: 7, rows: 6 },
      activeMutations: ['billiard'],
      pieces: basePieces,
    });
    const twoStacks = createInitialState({
      config: { cols: 7, rows: 6 },
      activeMutations: ['billiard', 'billiard'],
      pieces: basePieces,
    });
    const capped = createInitialState({
      config: { cols: 7, rows: 6 },
      activeMutations: ['billiard', 'billiard'],
      safety: { maxBounces: 3 },
      pieces: basePieces,
    });

    const maxOne = Math.max(0, ...getLegalMoves(oneStack, 'pb').map((m) => m.bounces));
    const maxTwo = Math.max(0, ...getLegalMoves(twoStacks, 'pb').map((m) => m.bounces));
    const maxCapped = Math.max(0, ...getLegalMoves(capped, 'pb').map((m) => m.bounces));

    expect(maxOne).toBe(BILLIARD_MAX_BOUNCES);
    expect(maxTwo).toBeGreaterThan(maxOne);
    expect(maxTwo).toBeLessThanOrEqual(BILLIARD_MAX_BOUNCES * 2);
    expect(maxCapped).toBe(3);

    const deepBounceMove = getLegalMoves(twoStacks, 'pb').find(
      (m) => m.bounces > BILLIARD_MAX_BOUNCES,
    );
    expect(deepBounceMove).toBeDefined();
    if (!deepBounceMove) return;

    const frozen = deepFreeze(twoStacks) as GameState;
    const sim = simulateMove(frozen, deepBounceMove);
    const exec = executeMove(twoStacks, deepBounceMove);
    expect(sim.events).toEqual(exec.events);
    expect(getPieceById(sim.previewState, 'pb')?.pos).toEqual(getPieceById(exec.state, 'pb')?.pos);
    expect(getPieceById(twoStacks, 'pb')?.pos).toEqual({ col: 3, row: 2 });
  });

  it('scales xray pierce count when stacked (1 stack < 2 stacks), clamps to safety.maxChainDepth, and matches simulateMove/executeMove', () => {
    registerCoreMutations();
    const basePieces = [
      createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
      createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 0, row: 3 }),
      createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 1, row: 3 }),
      createPiece({ id: 'e2', kind: 'pawn', team: 'enemy', col: 2, row: 3 }),
      createPiece({ id: 'e3', kind: 'pawn', team: 'enemy', col: 3, row: 3 }),
      createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
    ];

    const oneStack = createInitialState({
      activeMutations: ['xray'],
      pieces: basePieces,
    });
    const twoStacks = createInitialState({
      activeMutations: ['xray', 'xray'],
      pieces: basePieces,
    });

    const maxPierceOne = Math.max(
      0,
      ...getLegalMoves(oneStack, 'pr').map((m) => m.pierceIds.length),
    );
    const stackedMove = getLegalMoves(twoStacks, 'pr').find(
      (m) => m.to.col === 3 && m.to.row === 3,
    );

    expect(maxPierceOne).toBe(1);
    expect(stackedMove?.pierceIds).toEqual(['e1', 'e2']);
    expect(stackedMove?.captureIds).toEqual(['e1', 'e2', 'e3']);
    if (!stackedMove) return;

    const frozen = deepFreeze(twoStacks) as GameState;
    const sim = simulateMove(frozen, stackedMove);
    const exec = executeMove(twoStacks, stackedMove);
    expect(sim.events).toEqual(exec.events);
    expect(getPieceById(sim.previewState, 'e1')).toBeUndefined();
    expect(getPieceById(sim.previewState, 'e2')).toBeUndefined();
    expect(getPieceById(sim.previewState, 'e3')).toBeUndefined();
    expect(getPieceById(exec.state, 'e1')).toBeUndefined();
    expect(getPieceById(exec.state, 'e2')).toBeUndefined();
    expect(getPieceById(exec.state, 'e3')).toBeUndefined();
    expect(getPieceById(twoStacks, 'e1')).toBeDefined();

    // Verify safety.maxChainDepth clamps excessive custom pierce counts.
    clearMutations();
    registerMutation(createXrayMutation(999));
    const clampedState = createInitialState({
      activeMutations: ['xray'],
      safety: { maxChainDepth: 1 },
      pieces: basePieces,
    });
    const maxClampedPierce = Math.max(
      0,
      ...getLegalMoves(clampedState, 'pr').map((m) => m.pierceIds.length),
    );
    expect(maxClampedPierce).toBe(1);
  });
});

describe('Pin Bomb — Clavada Explosiva (#21)', () => {
  it('detects a pin, emits PIN_DETECTED -> PIN_DETONATED -> EXPLOSION, and damages adjacent enemies respecting reinforced', () => {
    registerCoreMutations();
    const state = createInitialState({
      activeMutations: ['pin_bomb'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 1, row: 1 }),
        createPiece({ id: 'ep_pinned', kind: 'pawn', team: 'enemy', col: 1, row: 3 }),
        createPiece({ id: 'ep_adj', kind: 'pawn', team: 'enemy', col: 2, row: 3 }),
        createPiece({
          id: 'er_reinf',
          kind: 'rook',
          team: 'enemy',
          col: 0,
          row: 3,
          material: 'reinforced',
        }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 1, row: 5 }),
      ],
    });

    // Move rook to (1,2) keeping pin straight along col 1 (rook -> ep_pinned -> ek).
    const move = getLegalMoves(state, 'pr').find((m) => m.to.col === 1 && m.to.row === 2);
    expect(move).toBeDefined();
    if (!move) return;

    const exec = executeMove(state, move);
    const pinIdx = exec.events.findIndex((e) => e.type === 'PIN_DETECTED');
    const detonateIdx = exec.events.findIndex((e) => e.type === 'PIN_DETONATED');
    const explosionIdx = exec.events.findIndex((e) => e.type === 'EXPLOSION');
    expect(pinIdx).toBeGreaterThanOrEqual(0);
    expect(detonateIdx).toBeGreaterThan(pinIdx);
    expect(explosionIdx).toBeGreaterThan(detonateIdx);

    // Adjacent normal pawn destroyed; adjacent reinforced rook downgraded to normal at HP 1.
    expect(getPieceById(exec.state, 'ep_adj')).toBeUndefined();
    const reinfAfter = getPieceById(exec.state, 'er_reinf');
    expect(reinfAfter?.hp).toBe(1);
    expect(reinfAfter?.material).toBe('normal');

    // Charge tag cleared after detonation.
    const pinnedAfter = getPieceById(exec.state, 'ep_pinned');
    expect(pinnedAfter && hasPieceTag(pinnedAfter, CHARGED_PIN_TAG)).toBe(false);
  });

  it('chains explosions when a pin bomb detonates an adjacent volatile enemy', () => {
    registerCoreMutations();
    const state = createInitialState({
      activeMutations: ['pin_bomb'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 1, row: 1 }),
        createPiece({ id: 'ep_pinned', kind: 'pawn', team: 'enemy', col: 1, row: 3 }),
        createPiece({
          id: 'ep_vol',
          kind: 'pawn',
          team: 'enemy',
          col: 2,
          row: 3,
          material: 'volatile',
        }),
        createPiece({ id: 'ep_far', kind: 'pawn', team: 'enemy', col: 3, row: 3 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 1, row: 5 }),
      ],
    });

    const move = getLegalMoves(state, 'pr').find((m) => m.to.col === 1 && m.to.row === 2);
    expect(move).toBeDefined();
    if (!move) return;

    const exec = executeMove(state, move);
    const explosions = exec.events.filter((e) => e.type === 'EXPLOSION');
    expect(explosions.length).toBeGreaterThanOrEqual(2);
    expect(getPieceById(exec.state, 'ep_vol')).toBeUndefined();
    expect(getPieceById(exec.state, 'ep_far')).toBeUndefined();
  });
});

describe('Pistón — Contagio de Movimiento (#22)', () => {
  it('advances allied pieces in the same column when a pawn captures diagonally, triggering promotions and push segments', () => {
    registerCoreMutations();
    const state = createInitialState({
      activeMutations: ['piston'],
      tiles: [{ coord: { col: 3, row: 2 }, kind: 'golden' }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'ally_r', kind: 'rook', team: 'player', col: 3, row: 1 }),
        createPiece({ id: 'ally_p', kind: 'pawn', team: 'player', col: 3, row: 4 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 3, row: 3 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const diagCapture = getLegalMoves(state, 'pp').find((m) => m.to.col === 3 && m.to.row === 3);
    expect(diagCapture).toBeDefined();
    if (!diagCapture) return;

    const exec = executeMove(state, diagCapture);
    expect(getPieceById(exec.state, 'ally_r')?.pos).toEqual({ col: 3, row: 2 });
    expect(getPieceById(exec.state, 'ally_p')?.pos).toEqual({ col: 3, row: 5 });
    expect(exec.events.some((e) => e.type === 'PIECE_PUSHED' && e.pieceId === 'ally_r')).toBe(true);
    expect(exec.events.some((e) => e.type === 'PIECE_PUSHED' && e.pieceId === 'ally_p')).toBe(true);
    expect(exec.result.move.path.some((seg) => seg.kind === 'push')).toBe(true);
    // Golden tile at (3,2) triggered by pushed rook!
    expect(exec.events.some((e) => e.type === 'GOLD_EARNED' && e.source === 'golden_tile')).toBe(
      true,
    );
    // Pushed pawn reaching last rank triggers promotion modal!
    expect(exec.state.status).toBe('awaiting_promotion');
    expect(exec.events.some((e) => e.type === 'PROMOTION_REQUIRED' && e.pieceId === 'ally_p')).toBe(
      true,
    );
  });
});

describe('Venganza Póstuma & Piece Materials (#23)', () => {
  it('grants allied bishops rook orthogonal sliding vectors when an allied rook is destroyed', () => {
    registerCoreMutations();
    const state = createInitialState({
      activeMutations: ['vengeance'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'pb', kind: 'bishop', team: 'player', col: 4, row: 1 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    // Enemy rook captures player rook at (2,2).
    const afterEnemy = executeEnemyTurn(state);
    expect(getPieceById(afterEnemy.state, 'pr')).toBeUndefined();
    const bishop = getPieceById(afterEnemy.state, 'pb');
    expect(bishop && hasPieceTag(bishop, INHERITED_ROOK_VECTORS_TAG)).toBe(true);
    expect(
      afterEnemy.events.some(
        (e) => e.type === 'MUTATION_TRIGGERED' && e.mutationId === 'vengeance',
      ),
    ).toBe(true);

    // Bishop can now slide orthogonally along column 4 and row 1!
    const bishopMoves = getLegalMoves(afterEnemy.state, 'pb');
    expect(bishopMoves.some((m) => m.to.col === 4 && m.to.row === 4)).toBe(true);
    expect(bishopMoves.some((m) => m.to.col === 1 && m.to.row === 1)).toBe(true);
  });

  it('handles golden piece bonuses, reinforced downgrade, and volatile explosions', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({
          id: 'pr',
          kind: 'rook',
          team: 'player',
          col: 1,
          row: 1,
          material: 'golden',
        }),
        createPiece({
          id: 'ev',
          kind: 'pawn',
          team: 'enemy',
          col: 1,
          row: 3,
          material: 'volatile',
        }),
        createPiece({
          id: 'er',
          kind: 'pawn',
          team: 'enemy',
          col: 2,
          row: 3,
          material: 'reinforced',
        }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const strike = getLegalMoves(state, 'pr').find((m) => m.to.col === 1 && m.to.row === 3);
    expect(strike).toBeDefined();
    if (!strike) return;

    const exec = executeMove(state, strike);
    // Volatile pawn exploded adjacent reinforced pawn -> hp 1, material downgraded to normal.
    expect(exec.events.some((e) => e.type === 'EXPLOSION' && e.sourceId === 'ev')).toBe(true);
    const reinf = getPieceById(exec.state, 'er');
    expect(reinf?.hp).toBe(1);
    expect(reinf?.material).toBe('normal');
    // Golden player rook earned +2 gold on capture.
    expect(exec.state.gold).toBe(2);
    expect(exec.events.some((e) => e.type === 'GOLD_EARNED' && e.amount === 2)).toBe(true);
  });
});

describe('Jaque como Recurso (#27)', () => {
  it('grants +1 move and gold on check up to maxCheckRewardsPerRoom', () => {
    const state = createInitialState({
      movesRemaining: 1,
      checkRewardsUsed: 0,
      safety: { maxCheckRewardsPerRoom: 2 },
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 2, row: 1 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 4 }),
      ],
    });

    const checkMove = getLegalMoves(state, 'pr').find((m) => m.to.col === 2 && m.to.row === 4);
    expect(checkMove).toBeDefined();
    if (!checkMove) return;

    const firstCheck = executeMove(state, checkMove);
    expect(firstCheck.state.status).toBe('playing'); // Survived thanks to +1 move!
    expect(firstCheck.state.movesRemaining).toBe(1);
    expect(firstCheck.state.checkRewardsUsed).toBe(1);
    expect(firstCheck.state.gold).toBe(2);
    expect(
      firstCheck.events.some(
        (e) => e.type === 'CHECK_REWARD' && e.countUsed === 1 && e.maxAllowed === 2,
      ),
    ).toBe(true);

    // Move already at cap -> no CHECK_REWARD emitted.
    const cappedState = createInitialState({
      movesRemaining: 2,
      checkRewardsUsed: 2,
      safety: { maxCheckRewardsPerRoom: 2 },
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 2, row: 1 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 4 }),
      ],
    });
    const cappedMove = getLegalMoves(cappedState, 'pr').find(
      (m) => m.to.col === 2 && m.to.row === 4,
    );
    expect(cappedMove).toBeDefined();
    if (!cappedMove) return;

    const secondCheck = executeMove(cappedState, cappedMove);
    expect(secondCheck.events.some((e) => e.type === 'CHECK_TRIGGERED')).toBe(true);
    expect(secondCheck.events.some((e) => e.type === 'CHECK_REWARD')).toBe(false);
    expect(secondCheck.state.movesRemaining).toBe(1);
  });
});
