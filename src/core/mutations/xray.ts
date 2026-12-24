import { isSlidingPiece } from '../moves';
import type { MutationDef } from '../types';

export const XRAY_PIERCE_COUNT = 1;

/**
 * M3 #20 — Ataque de Eco (Rayos X).
 * Allows player sliding pieces to pierce through enemy pieces along their ray
 * and continue capturing/moving behind them. Combines seamlessly with Billar and Toroidal.
 */
export function createXrayMutation(pierceCount = XRAY_PIERCE_COUNT): MutationDef {
  return {
    id: 'xray',
    name: 'Ataque de Eco',
    description: `Las piezas deslizantes perforan hasta ${pierceCount} enemigo en su rayo.`,
    priority: 20,
    hooks: {
      onCalculateLegalMoves(_ctx, piece, modifiers) {
        if (piece.team !== 'player' || !isSlidingPiece(piece.kind)) return;
        modifiers.rayModifiers = {
          ...modifiers.rayModifiers,
          pierceCount: Math.max(modifiers.rayModifiers.pierceCount, pierceCount),
        };
      },
      onAfterMove(ctx, move, piece) {
        if (piece.team !== 'player' || move.pierceIds.length === 0) return;
        ctx.emit({
          type: 'MUTATION_TRIGGERED',
          mutationId: 'xray',
          hook: 'onAfterMove',
          sourcePieceId: piece.id,
          at: { ...piece.pos },
          detail: `pierced:${move.pierceIds.length}`,
        });
      },
    },
  };
}

export const xrayMutation: MutationDef = createXrayMutation();
