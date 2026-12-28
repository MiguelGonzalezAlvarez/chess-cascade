import { PIECE_CATALOG, PROMOTABLE_MUTANT_KINDS } from '../data/pieces';
import {
  getPieceAt,
  getPieceById,
  getTile,
  movePiece,
  PIECE_BASE_VALUES,
  removePiece,
  setTile,
  updatePiece,
} from './board';
import { chebyshevDistance, getAdjacentCoords, isInBounds } from './coords';
import { getPromotionRow } from './moves';
import type {
  BoardConfig,
  Coord,
  GameEvent,
  GameState,
  HookContext,
  MutantPieceKind,
  Piece,
} from './types';

export const CRYSTAL_QUEEN_MAX_CAPTURES = 2;

export const PROMOTION_MUTANT_KINDS: readonly MutantPieceKind[] = PROMOTABLE_MUTANT_KINDS;

export interface PromotionOptionInfo {
  readonly kind: MutantPieceKind;
  readonly name: string;
  readonly description: string;
  readonly symbol: string;
  readonly effectTag: string;
  readonly maxCaptures?: number;
}

export interface MutantPromotionResult {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export interface CrystalQueenCaptureResult {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly shattered: boolean;
  readonly capturesMade: number;
}

const MUTANT_EFFECT_TAGS: Readonly<Record<string, string>> = {
  crystal_queen: 'Dama + Caballo · se rompe tras 2 capturas',
  electric_knight: 'Electrifica casillas ortogonales adyacentes',
  false_king: 'Provoca y atrae enemigos cercanos',
};

/**
 * Returns the 3 selectable mutant promotion options with localized catalog metadata.
 */
export function getPromotionOptions(): readonly PromotionOptionInfo[] {
  return PROMOTION_MUTANT_KINDS.map((kind) => {
    const entry = PIECE_CATALOG[kind];
    return {
      kind,
      name: entry.name,
      description: entry.description,
      symbol: entry.symbol,
      effectTag: MUTANT_EFFECT_TAGS[kind] ?? entry.description,
      ...(kind === 'crystal_queen' ? { maxCaptures: CRYSTAL_QUEEN_MAX_CAPTURES } : {}),
    };
  });
}

/**
 * Checks whether a pawn (or ghost pawn) stands on its promotion rank.
 */
export function hasPawnReachedPromotionRank(piece: Piece, config: BoardConfig): boolean {
  if (piece.kind !== 'pawn' && piece.kind !== 'ghost_pawn') {
    return false;
  }
  return piece.pos.row === getPromotionRow(piece.team, config.rows);
}

function readNumericTag(tags: readonly string[] | undefined, prefix: string): number | undefined {
  if (!tags) return undefined;
  const fullPrefix = `${prefix}:`;
  const match = tags.find((tag) => tag.startsWith(fullPrefix));
  if (!match) return undefined;
  const parsed = Number.parseInt(match.slice(fullPrefix.length), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function upsertTag(tags: readonly string[] | undefined, key: string, value: string): string[] {
  const prefix = `${key}:`;
  const filtered = (tags ?? []).filter((tag) => !tag.startsWith(prefix));
  filtered.push(`${prefix}${value}`);
  return filtered;
}

function ensureTag(tags: readonly string[] | undefined, tag: string): string[] {
  const base = tags ? [...tags] : [];
  if (!base.includes(tag)) {
    base.push(tag);
  }
  return base;
}

export function getCrystalQueenCaptures(piece: Piece): number {
  return readNumericTag(piece.tags, 'capturesMade') ?? 0;
}

export function getCrystalQueenMaxCaptures(piece: Piece): number {
  return readNumericTag(piece.tags, 'maxCaptures') ?? CRYSTAL_QUEEN_MAX_CAPTURES;
}

export function isMutantPromotionChoice(choice: string): choice is MutantPieceKind {
  return (PROMOTION_MUTANT_KINDS as readonly string[]).includes(choice);
}

/**
 * Applies mutant arrival effects when an `electric_knight` or `false_king`
 * is promoted or lands on a new square.
 */
export function applyMutantArrivalEffects(
  state: GameState,
  piece: Piece,
  pos: Coord,
): MutantPromotionResult {
  let nextState = state;
  const events: GameEvent[] = [];

  if (piece.kind === 'electric_knight') {
    const orthogonalNeighbors = getAdjacentCoords(pos, nextState.config, false);
    for (const neighbor of orthogonalNeighbors) {
      const existingTile = getTile(nextState, neighbor);
      if (existingTile.kind === 'electrified') continue;
      nextState = setTile(nextState, {
        coord: neighbor,
        kind: 'electrified',
        charges: 2,
        metadata: { sourceId: piece.id },
      });
      events.push({
        type: 'TILE_MODIFIED',
        coord: { col: neighbor.col, row: neighbor.row },
        previousKind: existingTile.kind,
        nextKind: 'electrified',
      });
    }
  } else if (piece.kind === 'false_king') {
    const enemies = nextState.pieces
      .filter((p) => p.team !== piece.team)
      .sort((a, b) => a.pos.row - b.pos.row || a.pos.col - b.pos.col || a.id.localeCompare(b.id));

    for (const enemy of enemies) {
      const dist = chebyshevDistance(enemy.pos, pos);
      if (dist === 0 || dist > 2) continue;

      if (dist === 1) {
        nextState = updatePiece(nextState, enemy.id, {
          tags: ensureTag(enemy.tags, 'taunted'),
        });
        continue;
      }

      const stepCoord: Coord = {
        col: enemy.pos.col + Math.sign(pos.col - enemy.pos.col),
        row: enemy.pos.row + Math.sign(pos.row - enemy.pos.row),
      };

      if (isInBounds(stepCoord, nextState.config) && !getPieceAt(nextState, stepCoord)) {
        const from = { col: enemy.pos.col, row: enemy.pos.row };
        nextState = movePiece(nextState, enemy.id, stepCoord);
        nextState = updatePiece(nextState, enemy.id, {
          tags: ensureTag(getPieceById(nextState, enemy.id)?.tags, 'taunted'),
        });
        events.push({
          type: 'PIECE_PUSHED',
          pieceId: enemy.id,
          from,
          to: stepCoord,
          sourceId: piece.id,
        });
      }
    }
  }

  return { state: nextState, events };
}

/**
 * Fires mutant arrival effects (`electric_knight` zap field or `false_king` taunt pull)
 * inside a HookContext, bounded by `ctx.state.safety.maxChainDepth`.
 */
export function triggerMutantArrivalEffects(ctx: HookContext, pieceId: string, pos: Coord): void {
  const piece = getPieceById(ctx.state, pieceId);
  if (!piece || (piece.kind !== 'electric_knight' && piece.kind !== 'false_king')) {
    return;
  }

  if (ctx.chainDepth >= ctx.state.safety.maxChainDepth) {
    ctx.emit({
      type: 'CHAIN_CAP_REACHED',
      limit: 'maxChainDepth',
      value: ctx.chainDepth,
    });
    return;
  }

  ctx.chainDepth += 1;
  try {
    const arrival = applyMutantArrivalEffects(ctx.state, piece, pos);
    ctx.state = arrival.state;
    for (const ev of arrival.events) {
      ctx.emit(ev);
    }
  } finally {
    ctx.chainDepth -= 1;
  }
}

/**
 * Applies a mutant promotion to the piece located at `pos`, immediately triggering
 * mutant-specific arrival effects (electric field or false-king taunt pull).
 */
export function applyMutantPromotion(
  state: GameState,
  pos: Coord,
  choice: MutantPieceKind,
): MutantPromotionResult {
  if (!isMutantPromotionChoice(choice)) {
    throw new Error(
      `Invalid mutant promotion choice "${choice}"; expected one of ${PROMOTION_MUTANT_KINDS.join(', ')}`,
    );
  }
  if (!isInBounds(pos, state.config)) {
    throw new Error(`Promotion position (${pos.col},${pos.row}) is out of bounds`);
  }

  const piece = getPieceAt(state, pos);
  if (!piece) {
    throw new Error(`No piece found at (${pos.col},${pos.row}) to promote`);
  }

  const fromKind = piece.kind;
  const events: GameEvent[] = [];

  let tags = ensureTag(piece.tags, choice);
  if (choice === 'crystal_queen') {
    tags = upsertTag(tags, 'maxCaptures', String(CRYSTAL_QUEEN_MAX_CAPTURES));
    tags = upsertTag(tags, 'capturesMade', '0');
  }

  let nextState = updatePiece(state, piece.id, {
    kind: choice,
    value: PIECE_BASE_VALUES[choice],
    tags,
  });

  if (nextState.status === 'awaiting_promotion') {
    const clearPending =
      !nextState.pendingPromotion || nextState.pendingPromotion.pieceId === piece.id;
    if (clearPending) {
      const { pendingPromotion: _discarded, ...rest } = nextState;
      void _discarded;
      nextState = {
        ...rest,
        status: 'playing',
      };
    }
  }

  events.push({
    type: 'PROMOTION_APPLIED',
    pieceId: piece.id,
    fromKind,
    toKind: choice,
    at: { col: pos.col, row: pos.row },
  });

  const promotedPiece = getPieceById(nextState, piece.id);
  if (promotedPiece) {
    const arrival = applyMutantArrivalEffects(nextState, promotedPiece, pos);
    nextState = arrival.state;
    events.push(...arrival.events);
  }

  return { state: nextState, events };
}

/**
 * Increments a Crystal Queen's capture counter by `capturesDelta` and shatters it
 * once it reaches its capture limit (`maxCaptures`, default 2).
 */
export function handleCrystalQueenCaptureLimit(
  state: GameState,
  pieceId: string,
  capturesDelta = 1,
): CrystalQueenCaptureResult {
  const piece = getPieceById(state, pieceId);
  if (piece?.kind !== 'crystal_queen') {
    return { state, events: [], shattered: false, capturesMade: 0 };
  }

  const currentCaptures = getCrystalQueenCaptures(piece);
  if (capturesDelta <= 0) {
    return { state, events: [], shattered: false, capturesMade: currentCaptures };
  }

  const maxCaptures = getCrystalQueenMaxCaptures(piece);
  const capturesMade = currentCaptures + capturesDelta;
  const updatedTags = upsertTag(piece.tags, 'capturesMade', String(capturesMade));

  if (capturesMade >= maxCaptures) {
    const nextState = removePiece(state, piece.id);
    const events: GameEvent[] = [
      {
        type: 'PIECE_DESTROYED',
        pieceId: piece.id,
        kind: piece.kind,
        team: piece.team,
        at: { col: piece.pos.col, row: piece.pos.row },
        cause: 'effect',
      },
    ];
    return { state: nextState, events, shattered: true, capturesMade };
  }

  const nextState = updatePiece(state, piece.id, { tags: updatedTags });
  return { state: nextState, events: [], shattered: false, capturesMade };
}
