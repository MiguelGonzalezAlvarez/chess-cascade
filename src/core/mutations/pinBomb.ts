import { getPieceAt, getPieceById, updatePiece } from '../board';
import { getAdjacentCoords } from '../coords';
import { destroyPieceWithHooks } from '../engine';
import { detectPins } from '../threats';
import { addPieceTag, hasPieceTag, removePieceTag } from '../tiles';
import type { HookContext, MutationDef, Piece, PinInfo } from '../types';

export const CHARGED_PIN_TAG = 'charged';

/**
 * Marks every enemy piece currently pinned by a player slider with the `charged` tag.
 */
export function chargePinnedPieces(ctx: HookContext, pins: readonly PinInfo[]): PinInfo[] {
  const charged: PinInfo[] = [];
  const seenPinned = new Set<string>();

  for (const pin of pins) {
    if (seenPinned.has(pin.pinnedId)) continue;
    const pinned = getPieceById(ctx.state, pin.pinnedId);
    if (pinned?.team !== 'enemy') continue;

    seenPinned.add(pin.pinnedId);
    if (!hasPieceTag(pinned, CHARGED_PIN_TAG)) {
      ctx.state = updatePiece(ctx.state, pinned.id, {
        tags: addPieceTag(pinned, CHARGED_PIN_TAG),
      });
    }
    charged.push(pin);
  }

  return charged;
}

/**
 * Detonates charged pinned enemy pieces at the end of move resolution,
 * damaging/destroying adjacent enemy pieces while respecting `reinforced`
 * material and `state.safety.maxChainDepth`.
 */
export function detonateChargedPins(ctx: HookContext, pins: readonly PinInfo[]): number {
  const ordered = [...pins].sort((a, b) => a.pinnedId.localeCompare(b.pinnedId));
  let detonatedCount = 0;

  for (const pin of ordered) {
    if (ctx.chainDepth >= ctx.state.safety.maxChainDepth) {
      ctx.emit({
        type: 'CHAIN_CAP_REACHED',
        limit: 'maxChainDepth',
        value: ctx.chainDepth,
      });
      break;
    }

    const pinned = getPieceById(ctx.state, pin.pinnedId);
    if (pinned?.team !== 'enemy' || !hasPieceTag(pinned, CHARGED_PIN_TAG)) continue;

    const center = { col: pinned.pos.col, row: pinned.pos.row };
    const adjCoords = getAdjacentCoords(center, ctx.state.config, true);
    const adjacentEnemies = adjCoords
      .map((c) => getPieceAt(ctx.state, c))
      .filter((p): p is Piece => p !== null && p.team === 'enemy');
    const affectedIds = adjacentEnemies.map((p) => p.id);

    // Disarm charge tag before resolving explosion to prevent re-trigger loops.
    ctx.state = updatePiece(ctx.state, pinned.id, {
      tags: removePieceTag(pinned, CHARGED_PIN_TAG),
    });

    ctx.emit({
      type: 'PIN_DETONATED',
      pin,
      affectedIds,
    });
    ctx.emit({
      type: 'EXPLOSION',
      sourceId: pin.pinnedId,
      center,
      radius: 1,
      coords: adjCoords,
      affectedIds,
    });

    detonatedCount += 1;
    ctx.chainDepth += 1;
    try {
      for (const enemy of adjacentEnemies) {
        destroyPieceWithHooks(ctx, enemy.id, 'pin_detonation', pin.pinnedId);
      }
    } finally {
      ctx.chainDepth -= 1;
    }
  }

  return detonatedCount;
}

/**
 * M3 #21 — Clavada Explosiva (Pin Bomb).
 * Any enemy piece pinned between an allied slider and another enemy piece is
 * marked `charged` and detonates at the end of the resolution phase, damaging
 * or destroying adjacent enemies.
 */
export const pinBombMutation: MutationDef = {
  id: 'pin_bomb',
  name: 'Clavada Explosiva',
  description: 'Las piezas enemigas clavadas se cargan y detonan dañando enemigos adyacentes.',
  priority: 40,
  hooks: {
    onAfterMove(ctx, _move, piece) {
      if (piece.team !== 'player') return;
      const pins = detectPins(ctx.state, 'player');
      if (pins.length === 0) return;

      const charged = chargePinnedPieces(ctx, pins);
      if (charged.length === 0) return;

      ctx.emit({
        type: 'MUTATION_TRIGGERED',
        mutationId: 'pin_bomb',
        hook: 'onAfterMove',
        sourcePieceId: piece.id,
        at: { ...piece.pos },
        detail: `charged:${charged.length}`,
      });

      detonateChargedPins(ctx, charged);
    },
  },
};
