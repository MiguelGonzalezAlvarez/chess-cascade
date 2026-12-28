import { getPieceAt, getPieceById, getTile, movePiece, setTile, updatePiece } from '../board';
import { coordKey, getAdjacentCoords, isInBounds, stepWithBounce } from '../coords';
import { triggerMutantArrivalEffects } from '../promotion';
import type {
  Coord,
  GameEvent,
  GameState,
  HookContext,
  PathSegment,
  Piece,
  TileKind,
  TileState,
  Vec2,
} from '../types';

export const TILE_GOLDEN_REWARD = 3;
export const ALTAR_SACRIFICE_GOLD = 2;
export const ALTAR_SACRIFICE_BONUS_MOVES = 1;
export const MAX_ALTAR_REWARDS_PER_ROOM = 3;
export const STUNNED_TAG = 'stunned';

export type DestroyPieceCallback = (
  ctx: HookContext,
  pieceId: string,
  cause: Extract<GameEvent, { type: 'PIECE_DESTROYED' }>['cause'],
  sourceId?: string,
  destroyedIds?: string[],
) => boolean;

export type AwardGoldCallback = (
  ctx: HookContext,
  amount: number,
  source: Extract<GameEvent, { type: 'GOLD_EARNED' }>['source'],
  at?: Coord,
) => void;

export interface TileEffectCallbacks {
  readonly destroyPiece: DestroyPieceCallback;
  readonly awardGold: AwardGoldCallback;
  readonly destroyedIds?: string[];
}

export function addPieceTag(piece: Piece, tag: string): readonly string[] {
  const existing = piece.tags ?? [];
  if (existing.includes(tag)) return existing;
  return [...existing, tag];
}

export function removePieceTag(piece: Piece, tag: string): readonly string[] {
  const existing = piece.tags ?? [];
  return existing.filter((t) => t !== tag);
}

export function hasPieceTag(piece: Piece, tag: string): boolean {
  return piece.tags?.includes(tag) ?? false;
}

/**
 * Replaces a tile at `coord` immutably and emits `TILE_MODIFIED` when the kind changes.
 */
export function modifyTile(
  ctx: HookContext,
  coord: Coord,
  nextKind: TileKind,
  options?: {
    readonly charges?: number;
    readonly metadata?: Readonly<Record<string, string | number | boolean>>;
  },
): TileState {
  const previous = getTile(ctx.state, coord);
  const nextTile: TileState = {
    coord: { col: coord.col, row: coord.row },
    kind: nextKind,
    ...(options?.charges !== undefined ? { charges: options.charges } : {}),
    ...(options?.metadata ? { metadata: { ...options.metadata } } : {}),
  };

  ctx.state = setTile(ctx.state, nextTile);

  if (previous.kind !== nextKind) {
    ctx.emit({
      type: 'TILE_MODIFIED',
      coord: { col: coord.col, row: coord.row },
      previousKind: previous.kind,
      nextKind,
    });
  }

  return nextTile;
}

/**
 * Converts a square into a sacrifice altar and emits `TILE_MODIFIED` + `ALTAR_CREATED`.
 */
export function createAltar(ctx: HookContext, coord: Coord, sourceId?: string): void {
  const current = getTile(ctx.state, coord);
  if (current.kind === 'altar') return;

  modifyTile(ctx, coord, 'altar', {
    charges: 1,
    ...(sourceId ? { metadata: { sourceId } } : {}),
  });

  ctx.emit({
    type: 'ALTAR_CREATED',
    coord: { col: coord.col, row: coord.row },
    ...(sourceId ? { sourceId } : {}),
  });
}

function consumeTileCharge(ctx: HookContext, tile: TileState): void {
  if (tile.charges === undefined) return;
  const remaining = tile.charges - 1;
  if (remaining <= 0) {
    modifyTile(ctx, tile.coord, 'normal');
  } else {
    ctx.state = setTile(ctx.state, {
      ...tile,
      charges: remaining,
    });
  }
}

function applyElectrifiedShockToEnemy(ctx: HookContext, enemyId: string, emitArc: boolean): void {
  const latest = getPieceById(ctx.state, enemyId);
  if (latest?.team !== 'enemy') return;

  const nextTags = addPieceTag(latest, STUNNED_TAG);
  if (latest.hp > 1) {
    ctx.state = updatePiece(ctx.state, latest.id, {
      tags: nextTags,
      hp: latest.hp - 1,
      ...(latest.material === 'reinforced' ? { material: 'normal' } : {}),
    });
  } else if (nextTags !== latest.tags) {
    ctx.state = updatePiece(ctx.state, latest.id, { tags: nextTags });
  }

  if (emitArc) {
    ctx.emit({
      type: 'TILE_TRIGGERED',
      coord: { col: latest.pos.col, row: latest.pos.row },
      kind: 'electrified',
      pieceId: latest.id,
    });
  }
}

/**
 * Resolves the effect of a piece entering a special tile.
 * Respects `ctx.state.safety.maxChainDepth` against recursive trampoline/lightning chains.
 */
export function applyTileEffectOnEnter(
  ctx: HookContext,
  pieceId: string,
  coord: Coord,
  moveDir: Vec2,
  callbacks: TileEffectCallbacks,
): void {
  const piece = getPieceById(ctx.state, pieceId);
  if (!piece) return;

  const tile = getTile(ctx.state, coord);
  if (tile.kind === 'normal') return;

  ctx.emit({
    type: 'TILE_TRIGGERED',
    coord: { col: coord.col, row: coord.row },
    kind: tile.kind,
    pieceId: piece.id,
  });

  switch (tile.kind) {
    case 'golden': {
      callbacks.awardGold(ctx, TILE_GOLDEN_REWARD, 'golden_tile', coord);
      if (tile.charges !== undefined) {
        consumeTileCharge(ctx, tile);
      } else {
        modifyTile(ctx, coord, 'normal');
      }
      return;
    }

    case 'trampoline': {
      if (ctx.chainDepth >= ctx.state.safety.maxChainDepth) {
        ctx.emit({
          type: 'CHAIN_CAP_REACHED',
          limit: 'maxChainDepth',
          value: ctx.chainDepth,
        });
        return;
      }

      if (moveDir.dx === 0 && moveDir.dy === 0) return;
      const step = stepWithBounce(coord, moveDir, ctx.state.config);
      if (step.next.col === coord.col && step.next.row === coord.row) return;

      const occupant = getPieceAt(ctx.state, step.next);
      if (!occupant) {
        ctx.state = movePiece(ctx.state, piece.id, step.next);
        ctx.emit({
          type: 'PIECE_PUSHED',
          pieceId: piece.id,
          from: { col: coord.col, row: coord.row },
          to: { col: step.next.col, row: step.next.row },
          sourceId: 'trampoline',
        });

        if (step.bounced) {
          ctx.emit({
            type: 'BOUNCE',
            pieceId: piece.id,
            at: { col: coord.col, row: coord.row },
            newDir: { ...step.dir },
            bounceIndex: 1,
          });
        }

        ctx.chainDepth += 1;
        try {
          triggerMutantArrivalEffects(ctx, piece.id, step.next);
          applyTileEffectOnEnter(ctx, piece.id, step.next, step.dir, callbacks);
        } finally {
          ctx.chainDepth -= 1;
        }
      } else if (occupant.team !== piece.team) {
        ctx.emit({
          type: 'PIECE_PUSHED',
          pieceId: piece.id,
          from: { col: coord.col, row: coord.row },
          to: { col: step.next.col, row: step.next.row },
          sourceId: 'trampoline',
          collidedWithId: occupant.id,
        });
        callbacks.destroyPiece(
          ctx,
          occupant.id,
          'push_collision',
          piece.id,
          callbacks.destroyedIds,
        );
      }
      return;
    }

    case 'altar': {
      if (piece.team === 'enemy') {
        callbacks.destroyPiece(ctx, piece.id, 'altar', 'altar', callbacks.destroyedIds);
        consumeTileCharge(ctx, tile);
      }
      return;
    }

    case 'electrified': {
      if (piece.team === 'enemy') {
        // Non-lethal stun + armor crack on primary target, then chain lightning to connected enemies.
        applyElectrifiedShockToEnemy(ctx, piece.id, false);

        const visited = new Set<string>([piece.id]);
        const queue: Coord[] = [{ col: coord.col, row: coord.row }];
        let chainedCount = 0;

        while (queue.length > 0) {
          const origin = queue.shift();
          if (!origin) break;

          const adjCoords = getAdjacentCoords(origin, ctx.state.config, true);
          const adjacentEnemies = adjCoords
            .map((c) => getPieceAt(ctx.state, c))
            .filter((p): p is Piece => p !== null && p.team === 'enemy' && !visited.has(p.id))
            .sort(
              (a, b) => a.pos.row - b.pos.row || a.pos.col - b.pos.col || a.id.localeCompare(b.id),
            );

          for (const adjEnemy of adjacentEnemies) {
            if (ctx.chainDepth + chainedCount >= ctx.state.safety.maxChainDepth) {
              ctx.emit({
                type: 'CHAIN_CAP_REACHED',
                limit: 'maxChainDepth',
                value: ctx.chainDepth + chainedCount,
              });
              queue.length = 0;
              break;
            }
            visited.add(adjEnemy.id);
            chainedCount += 1;
            applyElectrifiedShockToEnemy(ctx, adjEnemy.id, true);
            queue.push({ col: adjEnemy.pos.col, row: adjEnemy.pos.row });
          }
        }

        consumeTileCharge(ctx, tile);
      }
      return;
    }

    case 'burning': {
      if (piece.team === 'enemy' && piece.material !== 'reinforced') {
        callbacks.destroyPiece(ctx, piece.id, 'tile', 'burning', callbacks.destroyedIds);
      }
      return;
    }
  }
}

/**
 * Triggers golden tiles crossed along intermediate path squares (excluding the
 * final destination square, which is handled by `applyTileEffectOnEnter`).
 */
export function applyGoldenTilesAlongPath(
  ctx: HookContext,
  pieceId: string,
  path: readonly PathSegment[],
  destination: Coord,
  callbacks: TileEffectCallbacks,
): void {
  const seen = new Set<string>([coordKey(destination)]);
  for (const seg of path) {
    const key = coordKey(seg.to);
    if (seen.has(key)) continue;
    seen.add(key);

    if (!isInBounds(seg.to, ctx.state.config)) continue;
    const tile = getTile(ctx.state, seg.to);
    if (tile.kind === 'golden') {
      applyTileEffectOnEnter(
        ctx,
        pieceId,
        seg.to,
        {
          dx: Math.sign(seg.to.col - seg.from.col),
          dy: Math.sign(seg.to.row - seg.from.row),
        },
        callbacks,
      );
    }
  }
}

/**
 * Creates a sacrifice altar when an enemy captures a non-king player piece on a normal square
 * and grants a capped tactical sacrifice bonus (+1 move and +2 gold).
 */
export function handleAltarCreationOnEnemyCapture(
  ctx: HookContext,
  capturedPiece: Piece,
  at: Coord,
  awardGold?: AwardGoldCallback,
): void {
  if (capturedPiece.team !== 'player' || capturedPiece.kind === 'king') return;
  const tile = getTile(ctx.state, at);
  if (tile.kind !== 'normal') return;

  createAltar(ctx, at, capturedPiece.id);

  const used = ctx.state.altarRewardsUsed ?? 0;
  if (used < MAX_ALTAR_REWARDS_PER_ROOM) {
    ctx.state = {
      ...ctx.state,
      movesRemaining: ctx.state.movesRemaining + ALTAR_SACRIFICE_BONUS_MOVES,
      altarRewardsUsed: used + 1,
    };
    awardGold?.(ctx, ALTAR_SACRIFICE_GOLD, 'altar_sacrifice', at);
  }
}

export function isTileModified(state: GameState, coord: Coord): boolean {
  return getTile(state, coord).kind !== 'normal';
}
