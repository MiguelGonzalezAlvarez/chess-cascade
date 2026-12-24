import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  advanceToNextRoom,
  applyPromotion,
  applyReward,
  clearMutations,
  completeRoom,
  createInitialState,
  createPiece,
  createRun,
  executeMove,
  generateRewardOptions,
  getLegalMoves,
  getPieceById,
  getTile,
  isBossRoomIndex,
  loadRoomGameState,
  registerCoreMutations,
  simulateMove,
} from '../index';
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

describe('full-MVP integration (M1–M6)', () => {
  it('progresses deterministically through a seeded run from room 1 to rewards and boss slot', () => {
    registerCoreMutations();
    let run = createRun(987654, { startingGold: 15 });
    const loaded = loadRoomGameState(run);
    expect(loaded.status).toBe('playing');
    expect(loaded.pieces.some((p) => p.team === 'player' && p.kind === 'king')).toBe(true);

    // Clear 3 normal rooms to reach Act 1 Boss slot.
    for (let i = 0; i < 3; i++) {
      expect(isBossRoomIndex(run.roomIndex)).toBe(false);
      const roomState = loadRoomGameState(run);
      const wonRoom: GameState = {
        ...roomState,
        status: 'victory',
        gold: roomState.gold + 10,
      };
      const completed = completeRoom(run, wonRoom);
      expect(completed.status).toBe('reward');
      const options = generateRewardOptions(completed);
      expect(options).toHaveLength(3);
      const freeOrAffordable = options.find((opt) => opt.cost <= completed.gold);
      run = freeOrAffordable ? applyReward(completed, freeOrAffordable.id, options) : completed;
      run = advanceToNextRoom(run);
    }

    expect(run.act).toBe(1);
    expect(isBossRoomIndex(run.roomIndex)).toBe(true);
    const bossState = loadRoomGameState(run);
    expect(bossState.activeBosses.length).toBeGreaterThan(0);
  });

  it('wires crystal_queen queen+knight mobility and 2-capture shatter inside engine', () => {
    const state = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 4 }),
        createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 3, row: 3 }),
        createPiece({ id: 'e2', kind: 'pawn', team: 'enemy', col: 5, row: 4 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 0 }),
      ],
    });

    // Promote pawn to crystal_queen at (2,5).
    const advance = getLegalMoves(state, 'pp').find((m) => m.to.col === 2 && m.to.row === 5);
    expect(advance).toBeDefined();
    if (!advance) return;
    const waiting = executeMove(state, advance).state;
    expect(waiting.status).toBe('awaiting_promotion');

    const promoted = applyPromotion(waiting, 'pp', 'crystal_queen').state;
    expect(getPieceById(promoted, 'pp')?.kind).toBe('crystal_queen');

    // Verify crystal_queen gets BOTH knight leap (to 3,3) and sliding moves.
    const cqMoves = getLegalMoves(promoted, 'pp');
    const knightLeapCapture = cqMoves.find((m) => m.to.col === 3 && m.to.row === 3);
    expect(knightLeapCapture?.path[0]?.kind).toBe('jump');
    expect(knightLeapCapture?.captureIds).toContain('e1');
    if (!knightLeapCapture) return;

    // 1st capture keeps crystal_queen alive (capturesMade = 1).
    const afterCap1 = executeMove(promoted, knightLeapCapture).state;
    expect(getPieceById(afterCap1, 'pp')).toBeDefined();

    // 2nd capture shatters crystal_queen!
    const cap2 = getLegalMoves(afterCap1, 'pp').find((m) => m.to.col === 5 && m.to.row === 4);
    expect(cap2).toBeDefined();
    if (!cap2) return;
    const afterCap2 = executeMove(afterCap1, cap2);
    expect(getPieceById(afterCap2.state, 'pp')).toBeUndefined();
    expect(afterCap2.events.some((e) => e.type === 'PIECE_DESTROYED' && e.pieceId === 'pp')).toBe(
      true,
    );
  });

  it('triggers electric_knight tile electrification and false_king taunt pull on landing', () => {
    const elecState = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'ekn', kind: 'electric_knight', team: 'player', col: 1, row: 1 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const jump = getLegalMoves(elecState, 'ekn').find((m) => m.to.col === 2 && m.to.row === 3);
    expect(jump).toBeDefined();
    if (!jump) return;
    const afterJump = executeMove(elecState, jump);
    expect(getTile(afterJump.state, { col: 2, row: 4 }).kind).toBe('electrified');
    expect(getTile(afterJump.state, { col: 3, row: 3 }).kind).toBe('electrified');

    const fkState = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'fk', kind: 'false_king', team: 'player', col: 1, row: 2 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 4, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const step = getLegalMoves(fkState, 'fk').find((m) => m.to.col === 2 && m.to.row === 2);
    expect(step).toBeDefined();
    if (!step) return;
    const afterStep = executeMove(fkState, step);
    expect(getPieceById(afterStep.state, 'ep')?.pos).toEqual({ col: 3, row: 2 });
    expect(afterStep.events.some((e) => e.type === 'PIECE_PUSHED' && e.pieceId === 'ep')).toBe(
      true,
    );
  });

  it('tracks secondary pin-bomb kills inside SimulationResult.destroyedIds without mutating input', () => {
    registerCoreMutations();
    const pinBoard = deepFreeze(
      createInitialState({
        activeMutations: ['billiard', 'xray', 'pin_bomb'],
        pieces: [
          createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
          createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 2, row: 1 }),
          createPiece({ id: 'pinned', kind: 'pawn', team: 'enemy', col: 3, row: 3 }),
          createPiece({ id: 'adj', kind: 'pawn', team: 'enemy', col: 4, row: 3 }),
          createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 3, row: 5 }),
        ],
      }),
    ) as GameState;

    const pinMove = getLegalMoves(pinBoard, 'pr').find((m) => m.to.col === 3 && m.to.row === 1);
    expect(pinMove).toBeDefined();
    if (!pinMove) return;

    const sim = simulateMove(pinBoard, pinMove);
    expect(sim.pinsDetected.length).toBeGreaterThanOrEqual(1);
    expect(sim.events.some((e) => e.type === 'PIN_DETONATED')).toBe(true);
    expect(sim.destroyedIds).toContain('adj');
    // Original frozen state untouched.
    expect(getPieceById(pinBoard, 'adj')).toBeDefined();
  });

  it('keeps src/data/ pure with zero React, DOM, or Math.random dependencies', () => {
    const dataDir = fileURLToPath(new URL('../../data', import.meta.url));
    const files = readdirSync(dataDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(5);

    const forbidden = [
      /from\s+['"]react['"]/,
      /from\s+['"]react-dom['"]/,
      /\bwindow\b/,
      /\bdocument\b/,
      /\bAudioContext\b/,
      /\bMath\.random\s*\(/,
    ];
    for (const file of files) {
      const content = readFileSync(join(dataDir, file), 'utf8');
      for (const pattern of forbidden) {
        expect(pattern.test(content), `${file} matched ${pattern}`).toBe(false);
      }
    }
  });
});
