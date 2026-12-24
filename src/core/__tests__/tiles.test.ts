import { describe, expect, it } from 'vitest';
import { createInitialState, createPiece, getPieceById, getTile } from '../board';
import { executeEnemyTurn, executeMove, getLegalMoves } from '../engine';
import { hasPieceTag, STUNNED_TAG, TILE_GOLDEN_REWARD } from '../tiles';

describe('tile modifiers (#30)', () => {
  it('awards gold when stepping on or crossing a golden tile and clears single-charge tile', () => {
    const state = createInitialState({
      tiles: [
        { coord: { col: 2, row: 2 }, kind: 'golden' },
        { coord: { col: 4, row: 2 }, kind: 'golden' },
      ],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 0, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const move = getLegalMoves(state, 'pr').find((m) => m.to.col === 4 && m.to.row === 2);
    expect(move).toBeDefined();
    if (!move) return;

    const exec = executeMove(state, move);
    expect(exec.state.gold).toBe(TILE_GOLDEN_REWARD * 2);
    expect(exec.events.filter((e) => e.type === 'TILE_TRIGGERED')).toHaveLength(2);
    expect(
      exec.events.filter((e) => e.type === 'GOLD_EARNED' && e.source === 'golden_tile'),
    ).toHaveLength(2);
    expect(getTile(exec.state, { col: 2, row: 2 }).kind).toBe('normal');
    expect(getTile(exec.state, { col: 4, row: 2 }).kind).toBe('normal');
  });

  it('pushes piece an extra step on trampoline and bounces off edge', () => {
    const state = createInitialState({
      tiles: [{ coord: { col: 5, row: 2 }, kind: 'trampoline' }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pr', kind: 'rook', team: 'player', col: 3, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const move = getLegalMoves(state, 'pr').find((m) => m.to.col === 5 && m.to.row === 2);
    expect(move).toBeDefined();
    if (!move) return;

    const exec = executeMove(state, move);
    // Moving right onto edge trampoline (5,2) bounces back left to (4,2).
    expect(getPieceById(exec.state, 'pr')?.pos).toEqual({ col: 4, row: 2 });
    expect(exec.events.some((e) => e.type === 'TILE_TRIGGERED' && e.kind === 'trampoline')).toBe(
      true,
    );
    expect(exec.events.some((e) => e.type === 'PIECE_PUSHED' && e.sourceId === 'trampoline')).toBe(
      true,
    );
    expect(exec.events.some((e) => e.type === 'BOUNCE')).toBe(true);
  });

  it('creates an altar when an enemy captures a player piece, and damages enemies entering an existing altar', () => {
    const sacState = createInitialState({
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const afterSac = executeEnemyTurn(sacState);
    expect(getPieceById(afterSac.state, 'pp')).toBeUndefined();
    expect(getTile(afterSac.state, { col: 2, row: 2 }).kind).toBe('altar');
    expect(afterSac.events.some((e) => e.type === 'ALTAR_CREATED')).toBe(true);
    expect(afterSac.events.some((e) => e.type === 'TILE_MODIFIED' && e.nextKind === 'altar')).toBe(
      true,
    );

    // Existing altar destroys entering enemy piece.
    const directState = createInitialState({
      tiles: [{ coord: { col: 2, row: 2 }, kind: 'altar', charges: 1 }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const directExec = executeEnemyTurn(directState);
    expect(directExec.events.some((e) => e.type === 'TILE_TRIGGERED' && e.kind === 'altar')).toBe(
      true,
    );
    expect(getPieceById(directExec.state, 'er')).toBeUndefined();
    expect(directExec.events.some((e) => e.type === 'PIECE_DESTROYED' && e.cause === 'altar')).toBe(
      true,
    );
  });

  it('destroys non-reinforced enemies entering burning tiles and spares reinforced ones', () => {
    const normalBurn = createInitialState({
      tiles: [{ coord: { col: 2, row: 2 }, kind: 'burning' }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const burnExec = executeEnemyTurn(normalBurn);
    expect(getPieceById(burnExec.state, 'er')).toBeUndefined();
    expect(burnExec.events.some((e) => e.type === 'TILE_TRIGGERED' && e.kind === 'burning')).toBe(
      true,
    );

    const reinfBurn = createInitialState({
      tiles: [{ coord: { col: 2, row: 2 }, kind: 'burning' }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({
          id: 'er',
          kind: 'rook',
          team: 'enemy',
          col: 2,
          row: 5,
          material: 'reinforced',
        }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const reinfExec = executeEnemyTurn(reinfBurn);
    expect(getPieceById(reinfExec.state, 'er')).toBeDefined();
    expect(getPieceById(reinfExec.state, 'er')?.hp).toBe(2);
  });

  it('stuns and damages reinforced enemy entering electrified tile, causing it to skip next turn', () => {
    const state = createInitialState({
      tiles: [{ coord: { col: 2, row: 2 }, kind: 'electrified', charges: 1 }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({
          id: 'er',
          kind: 'rook',
          team: 'enemy',
          col: 2,
          row: 5,
          material: 'reinforced',
        }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const first = executeEnemyTurn(state);
    const stunnedRook = getPieceById(first.state, 'er');
    expect(stunnedRook).toBeDefined();
    expect(stunnedRook?.hp).toBe(1);
    expect(stunnedRook?.material).toBe('normal');
    expect(stunnedRook && hasPieceTag(stunnedRook, STUNNED_TAG)).toBe(true);

    // Next enemy turn clears stun instead of moving the rook!
    const afterSkip = executeEnemyTurn(first.state);
    const recoveredRook = getPieceById(afterSkip.state, 'er');
    expect(recoveredRook && hasPieceTag(recoveredRook, STUNNED_TAG)).toBe(false);
    expect(recoveredRook?.pos).toEqual({ col: 2, row: 2 });
  });
});
