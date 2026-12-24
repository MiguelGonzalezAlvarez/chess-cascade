import { isSlidingPiece } from '../moves';
import type { MutationDef } from '../types';

export const BILLIARD_MAX_BOUNCES = 2;

/**
 * M3 #19 — Rebote en Bordes (Billar).
 * Allows player sliding pieces (rook, bishop, queen, crystal_queen) to reflect
 * off board boundaries up to `BILLIARD_MAX_BOUNCES` times, clamped by `safety.maxBounces`.
 */
export function createBilliardMutation(maxBounces = BILLIARD_MAX_BOUNCES): MutationDef {
  return {
    id: 'billiard',
    name: 'Rebote en Bordes',
    description: `Las piezas deslizantes rebotan en los bordes del tablero hasta ${maxBounces} veces.`,
    priority: 10,
    hooks: {
      onCalculateLegalMoves(ctx, piece, modifiers) {
        if (piece.team !== 'player' || !isSlidingPiece(piece.kind)) return;
        const capped = Math.max(0, Math.min(maxBounces, ctx.state.safety.maxBounces));
        modifiers.rayModifiers = {
          ...modifiers.rayModifiers,
          maxBounces: Math.max(modifiers.rayModifiers.maxBounces, capped),
        };
      },
      onAfterMove(ctx, move, piece) {
        if (piece.team !== 'player' || move.bounces <= 0) return;
        ctx.emit({
          type: 'MUTATION_TRIGGERED',
          mutationId: 'billiard',
          hook: 'onAfterMove',
          sourcePieceId: piece.id,
          at: { ...piece.pos },
          detail: `bounces:${move.bounces}`,
        });
      },
    },
  };
}

export const billiardMutation: MutationDef = createBilliardMutation();
