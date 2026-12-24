import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, createPiece, getPieceById, getPieces } from '../board';
import { clearMutations, executeEnemyTurn, executeMove, getLegalMoves } from '../engine';
import { registerCoreMutations } from '../mutations';
import { computeThreatMap } from '../threats';

afterEach(() => {
  clearMutations();
});

describe('boss modifiers (#31, #32, #33, #34)', () => {
  it('slides all pieces laterally on turn end (lateral_gravity_left / right)', () => {
    const leftState = createInitialState({
      activeBosses: ['lateral_gravity_left'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 2, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 3, row: 0 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const afterLeft = executeEnemyTurn(leftState);
    expect(getPieceById(afterLeft.state, 'pk')?.pos).toEqual({ col: 1, row: 0 });
    expect(getPieceById(afterLeft.state, 'pp')?.pos).toEqual({ col: 2, row: 0 });
    expect(
      afterLeft.events.some(
        (e) => e.type === 'GRAVITY_SLIDE' && e.direction === 'left' && e.pieceId === 'pk',
      ),
    ).toBe(true);

    const rightState = createInitialState({
      activeBosses: ['lateral_gravity_right'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 1, row: 0 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const afterRight = executeEnemyTurn(rightState);
    expect(getPieceById(afterRight.state, 'pk')?.pos).toEqual({ col: 2, row: 0 });
    expect(getPieceById(afterRight.state, 'ek')?.pos.col).toBe(5); // Clamped to right edge.
    expect(
      afterRight.events.some((e) => e.type === 'GRAVITY_SLIDE' && e.direction === 'right'),
    ).toBe(true);
  });

  it('triggers burning/golden tiles when lateral gravity slides pieces into them', () => {
    const state = createInitialState({
      activeBosses: ['lateral_gravity_left'],
      tiles: [{ coord: { col: 1, row: 3 }, kind: 'golden' }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 2, row: 3 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const after = executeEnemyTurn(state);
    expect(getPieceById(after.state, 'pk')?.pos).toEqual({ col: 1, row: 3 });
    expect(after.state.gold).toBe(3);
    expect(after.events.some((e) => e.type === 'GOLD_EARNED' && e.source === 'golden_tile')).toBe(
      true,
    );
  });

  it('wraps rays across board edges safely on toroidal boards and emits WRAP_AROUND', () => {
    const state = createInitialState({
      activeBosses: ['toroidal'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 5, row: 3 }),
        createPiece({ id: 'blocker', kind: 'pawn', team: 'player', col: 3, row: 3 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 0, row: 3 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 4, row: 5 }),
      ],
    });

    const wrapMove = getLegalMoves(state, 'pr').find((m) => m.to.col === 0 && m.to.row === 3);
    expect(wrapMove).toBeDefined();
    if (!wrapMove) return;

    expect(wrapMove.wraps).toBe(1);
    expect(wrapMove.path[0]?.kind).toBe('wrap');

    const threats = computeThreatMap(state, 'player');
    expect(threats.attackedByCoord['0,3']).toContain('pr');

    const exec = executeMove(state, wrapMove);
    expect(exec.events.some((e) => e.type === 'WRAP_AROUND')).toBe(true);
    expect(getPieceById(exec.state, 'ep')).toBeUndefined();
  });

  it('combines Rayos X + Billar + Toroidal without infinite loops and pierces across wrap edge', () => {
    registerCoreMutations();
    const state = createInitialState({
      activeMutations: ['billiard', 'xray'],
      activeBosses: ['toroidal'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 4, row: 2 }),
        createPiece({ id: 'e1', kind: 'pawn', team: 'enemy', col: 5, row: 2 }),
        createPiece({ id: 'e2', kind: 'pawn', team: 'enemy', col: 0, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 3, row: 5 }),
      ],
    });

    const combo = getLegalMoves(state, 'pr').find((m) => m.to.col === 0 && m.to.row === 2);
    expect(combo).toBeDefined();
    if (!combo) return;
    expect(combo.wraps).toBeGreaterThanOrEqual(1);
    expect(combo.pierceIds).toEqual(['e1']);

    const exec = executeMove(state, combo);
    expect(exec.events.some((e) => e.type === 'PIERCE' && e.targetId === 'e1')).toBe(true);
    expect(exec.events.some((e) => e.type === 'WRAP_AROUND')).toBe(true);
    expect(getPieceById(exec.state, 'e1')).toBeUndefined();
    expect(getPieceById(exec.state, 'e2')).toBeUndefined();
  });

  it('spawns a ghost_pawn on the horizontally symmetric empty square under Mirror boss', () => {
    const state = createInitialState({
      activeBosses: ['mirror'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 4, row: 3 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 1, row: 3 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    // Attacker starts on mirror square (4,3) and captures (1,3) -> attacker vacates (4,3),
    // so ghost_pawn cleanly spawns at (4,3)!
    const capture = getLegalMoves(state, 'pr').find((m) => m.to.col === 1 && m.to.row === 3);
    expect(capture).toBeDefined();
    if (!capture) return;

    const exec = executeMove(state, capture);
    const spawnEvent = exec.events.find((e) => e.type === 'MIRROR_SPAWN');
    expect(spawnEvent).toBeDefined();
    if (spawnEvent && spawnEvent.type === 'MIRROR_SPAWN') {
      expect(spawnEvent.at).toEqual({ col: 4, row: 3 });
      const ghost = getPieceById(exec.state, spawnEvent.spawnedPieceId);
      expect(ghost?.kind).toBe('ghost_pawn');
      expect(ghost?.team).toBe('enemy');
    }

    // No spawn if symmetric square is occupied.
    const blockedMirror = createInitialState({
      activeBosses: ['mirror'],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 4, row: 3 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 1, row: 1 }),
        createPiece({ id: 'ep', kind: 'pawn', team: 'enemy', col: 1, row: 3 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const blockedCapture = getLegalMoves(blockedMirror, 'pr').find(
      (m) => m.to.col === 1 && m.to.row === 3,
    );
    expect(blockedCapture).toBeDefined();
    if (!blockedCapture) return;

    const blockedExec = executeMove(blockedMirror, blockedCapture);
    expect(blockedExec.events.some((e) => e.type === 'MIRROR_SPAWN')).toBe(false);
    expect(getPieces(blockedExec.state, { kind: 'ghost_pawn' })).toHaveLength(0);
  });
});
