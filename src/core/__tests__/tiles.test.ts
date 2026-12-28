import { describe, expect, it } from 'vitest';
import { createInitialState, createPiece, getPieceById, getTile } from '../board';
import { executeEnemyTurn, executeMove, getLegalMoves } from '../engine';
import {
  ALTAR_SACRIFICE_BONUS_MOVES,
  ALTAR_SACRIFICE_GOLD,
  hasPieceTag,
  MAX_ALTAR_REWARDS_PER_ROOM,
  STUNNED_TAG,
  TILE_GOLDEN_REWARD,
} from '../tiles';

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

  it('awards a capped tactical sacrifice bonus (+1 move and +2 gold) when an enemy captures a player piece to create an altar', () => {
    const sacState = createInitialState({
      movesRemaining: 4,
      gold: 1,
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const afterSac = executeEnemyTurn(sacState);
    expect(getTile(afterSac.state, { col: 2, row: 2 }).kind).toBe('altar');
    expect(afterSac.events.some((e) => e.type === 'ALTAR_CREATED')).toBe(true);
    expect(afterSac.state.movesRemaining).toBe(4 + ALTAR_SACRIFICE_BONUS_MOVES);
    expect(afterSac.state.gold).toBe(1 + ALTAR_SACRIFICE_GOLD);
    expect(afterSac.state.altarRewardsUsed).toBe(1);
    expect(
      afterSac.events.some(
        (e) =>
          e.type === 'GOLD_EARNED' &&
          e.amount === ALTAR_SACRIFICE_GOLD &&
          e.source === 'altar_sacrifice',
      ),
    ).toBe(true);

    // Cap at MAX_ALTAR_REWARDS_PER_ROOM sacrifice rewards per room.
    const cappedState = createInitialState({
      movesRemaining: 4,
      gold: 10,
      altarRewardsUsed: MAX_ALTAR_REWARDS_PER_ROOM,
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const afterCapped = executeEnemyTurn(cappedState);
    expect(getTile(afterCapped.state, { col: 2, row: 2 }).kind).toBe('altar');
    expect(afterCapped.state.movesRemaining).toBe(4);
    expect(afterCapped.state.gold).toBe(10);
    expect(afterCapped.events.some((e) => e.type === 'GOLD_EARNED')).toBe(false);

    // Capturing the player king ends in defeat without granting an altar sacrifice bonus.
    const kingCaptureState = createInitialState({
      movesRemaining: 4,
      gold: 10,
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const afterKingCapture = executeEnemyTurn(kingCaptureState);
    expect(afterKingCapture.state.status).toBe('defeat');
    expect(afterKingCapture.state.movesRemaining).toBe(4);
    expect(afterKingCapture.state.gold).toBe(10);
    expect(afterKingCapture.events.some((e) => e.type === 'ALTAR_CREATED')).toBe(false);
  });

  it('stuns normal enemies on electrified tiles without killing them and chains lightning to adjacent enemies', () => {
    const state = createInitialState({
      tiles: [{ coord: { col: 2, row: 2 }, kind: 'electrified', charges: 1 }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ep1', kind: 'pawn', team: 'enemy', col: 3, row: 2 }),
        createPiece({
          id: 'ep2',
          kind: 'pawn',
          team: 'enemy',
          col: 4,
          row: 3,
          material: 'reinforced',
        }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });

    const first = executeEnemyTurn(state);
    const stunnedRook = getPieceById(first.state, 'er');
    const chainedPawn1 = getPieceById(first.state, 'ep1');
    const chainedPawn2 = getPieceById(first.state, 'ep2');

    // Primary and chained normal enemies survive and are stunned (distinct from lethal burning).
    expect(stunnedRook).toBeDefined();
    expect(stunnedRook && hasPieceTag(stunnedRook, STUNNED_TAG)).toBe(true);
    expect(chainedPawn1).toBeDefined();
    expect(chainedPawn1 && hasPieceTag(chainedPawn1, STUNNED_TAG)).toBe(true);
    expect(chainedPawn2).toBeDefined();
    expect(chainedPawn2 && hasPieceTag(chainedPawn2, STUNNED_TAG)).toBe(true);
    expect(chainedPawn2?.hp).toBe(1);
    expect(chainedPawn2?.material).toBe('normal');

    expect(
      first.events.some(
        (e) => e.type === 'TILE_TRIGGERED' && e.kind === 'electrified' && e.pieceId === 'ep1',
      ),
    ).toBe(true);
    expect(
      first.events.some(
        (e) => e.type === 'TILE_TRIGGERED' && e.kind === 'electrified' && e.pieceId === 'ep2',
      ),
    ).toBe(true);
    expect(first.events.some((e) => e.type === 'PIECE_DESTROYED' && e.pieceId === 'er')).toBe(
      false,
    );

    // Next enemy turn clears stun without moving stunned rook or stunned chained pawns.
    const second = executeEnemyTurn(first.state);
    const recoveredRook = getPieceById(second.state, 'er');
    const recoveredPawn1 = getPieceById(second.state, 'ep1');
    const recoveredPawn2 = getPieceById(second.state, 'ep2');
    expect(recoveredRook?.pos).toEqual({ col: 2, row: 2 });
    expect(recoveredRook && hasPieceTag(recoveredRook, STUNNED_TAG)).toBe(false);
    expect(recoveredPawn1 && hasPieceTag(recoveredPawn1, STUNNED_TAG)).toBe(false);
    expect(recoveredPawn2 && hasPieceTag(recoveredPawn2, STUNNED_TAG)).toBe(false);

    // Chain lightning respects safety.maxChainDepth and emits CHAIN_CAP_REACHED.
    const cappedZapState = createInitialState({
      safety: { maxChainDepth: 1 },
      tiles: [{ coord: { col: 2, row: 2 }, kind: 'electrified', charges: 1 }],
      pieces: [
        createPiece({ id: 'pk', kind: 'king', team: 'player', col: 0, row: 0 }),
        createPiece({ id: 'pp', kind: 'pawn', team: 'player', col: 2, row: 2 }),
        createPiece({ id: 'er', kind: 'rook', team: 'enemy', col: 2, row: 5 }),
        createPiece({ id: 'ep1', kind: 'pawn', team: 'enemy', col: 3, row: 2 }),
        createPiece({ id: 'ep2', kind: 'pawn', team: 'enemy', col: 4, row: 2 }),
        createPiece({ id: 'ek', kind: 'king', team: 'enemy', col: 5, row: 5 }),
      ],
    });
    const cappedZap = executeEnemyTurn(cappedZapState);
    expect(
      cappedZap.events.some((e) => e.type === 'CHAIN_CAP_REACHED' && e.limit === 'maxChainDepth'),
    ).toBe(true);
    const cappedPawn1 = getPieceById(cappedZap.state, 'ep1');
    const cappedPawn2 = getPieceById(cappedZap.state, 'ep2');
    expect(cappedPawn1 && hasPieceTag(cappedPawn1, STUNNED_TAG)).toBe(true);
    expect(cappedPawn2 && hasPieceTag(cappedPawn2, STUNNED_TAG)).toBe(false);
  });
});
