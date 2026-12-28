import { createPiece, getPieceAt, movePiece, placePiece } from '../board';
import { isInBounds, mirrorCoordHorizontal } from '../coords';
import { triggerMutantArrivalEffects } from '../promotion';
import { applyTileEffectOnEnter, type TileEffectCallbacks } from '../tiles';
import type { BossModifierId, Coord, GameState, HookContext, Piece } from '../types';

export function hasBossModifier(state: GameState, modifier: BossModifierId): boolean {
  return state.activeBosses.includes(modifier);
}

export function isToroidalBoard(state: GameState): boolean {
  return hasBossModifier(state, 'toroidal');
}

/**
 * Boss #31 — Gravedad Lateral.
 * Slides every piece 1 square left or right if the target cell is in bounds and empty.
 * Pieces closer to the destination edge move first so chains compact cleanly.
 */
export function applyLateralGravity(
  ctx: HookContext,
  direction: 'left' | 'right',
  tileCallbacks?: TileEffectCallbacks,
): number {
  const dx = direction === 'left' ? -1 : 1;
  const ordered = [...ctx.state.pieces].sort((a, b) => {
    if (a.pos.col !== b.pos.col) {
      return direction === 'left' ? a.pos.col - b.pos.col : b.pos.col - a.pos.col;
    }
    if (a.pos.row !== b.pos.row) return a.pos.row - b.pos.row;
    return a.id.localeCompare(b.id);
  });

  let movedCount = 0;
  for (const snapshot of ordered) {
    const piece = getPieceAt(ctx.state, snapshot.pos);
    if (!piece || piece.id !== snapshot.id) continue;

    const target: Coord = { col: piece.pos.col + dx, row: piece.pos.row };
    if (!isInBounds(target, ctx.state.config)) continue;
    if (getPieceAt(ctx.state, target)) continue;

    const from: Coord = { col: piece.pos.col, row: piece.pos.row };
    ctx.state = movePiece(ctx.state, piece.id, target);
    movedCount += 1;

    ctx.emit({
      type: 'GRAVITY_SLIDE',
      pieceId: piece.id,
      from,
      to: target,
      direction,
    });

    triggerMutantArrivalEffects(ctx, piece.id, target);

    if (tileCallbacks) {
      applyTileEffectOnEnter(ctx, piece.id, target, { dx, dy: 0 }, tileCallbacks);
    }
  }

  return movedCount;
}

/**
 * Runs end-of-turn physics for all active boss modifiers.
 */
export function applyActiveBossTurnEndEffects(
  ctx: HookContext,
  tileCallbacks?: TileEffectCallbacks,
): void {
  for (const boss of ctx.state.activeBosses) {
    if (boss === 'lateral_gravity_left') {
      applyLateralGravity(ctx, 'left', tileCallbacks);
    } else if (boss === 'lateral_gravity_right') {
      applyLateralGravity(ctx, 'right', tileCallbacks);
    }
  }
}

/**
 * Boss #33 — Espejo.
 * Whenever the player captures an enemy piece, spawns an enemy `ghost_pawn`
 * on the horizontally symmetric square if it is in bounds and empty.
 */
export function handleMirrorSpawnOnCapture(
  ctx: HookContext,
  capturedPiece: Piece,
  at: Coord,
): Piece | null {
  if (!hasBossModifier(ctx.state, 'mirror')) return null;
  if (capturedPiece.team !== 'enemy') return null;
  if (ctx.chainDepth >= ctx.state.safety.maxChainDepth) {
    ctx.emit({
      type: 'CHAIN_CAP_REACHED',
      limit: 'maxChainDepth',
      value: ctx.chainDepth,
    });
    return null;
  }

  const mirrorCoord = mirrorCoordHorizontal(at, ctx.state.config);
  if (!isInBounds(mirrorCoord, ctx.state.config)) return null;
  if (mirrorCoord.col === at.col && mirrorCoord.row === at.row) return null;
  if (getPieceAt(ctx.state, mirrorCoord)) return null;

  // Generate a collision-free deterministic piece ID.
  let seq = 1;
  let spawnedId = `ghost_${ctx.state.turn}_${capturedPiece.id}_${seq}`;
  const existingIds = new Set(ctx.state.pieces.map((p) => p.id));
  while (existingIds.has(spawnedId)) {
    seq += 1;
    spawnedId = `ghost_${ctx.state.turn}_${capturedPiece.id}_${seq}`;
  }

  const ghost = createPiece({
    id: spawnedId,
    kind: 'ghost_pawn',
    team: 'enemy',
    col: mirrorCoord.col,
    row: mirrorCoord.row,
  });

  ctx.state = placePiece(ctx.state, ghost);
  ctx.emit({
    type: 'MIRROR_SPAWN',
    sourcePieceId: capturedPiece.id,
    spawnedPieceId: ghost.id,
    at: mirrorCoord,
  });

  return ghost;
}
