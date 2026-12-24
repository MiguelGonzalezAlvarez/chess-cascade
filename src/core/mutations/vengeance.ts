import { getPieces, updatePiece } from '../board';
import { INHERITED_ROOK_VECTORS_TAG } from '../moves';
import { addPieceTag, hasPieceTag } from '../tiles';
import type { MutationDef } from '../types';

export { INHERITED_ROOK_VECTORS_TAG };

/**
 * M3 #23 — Venganza Póstuma.
 * When an allied Rook is captured or destroyed, all surviving allied Bishops
 * inherit Rook orthogonal sliding vectors (`inherited_rook_vectors`) for the
 * remainder of the room.
 */
export const vengeanceMutation: MutationDef = {
  id: 'vengeance',
  name: 'Venganza Póstuma',
  description: 'Si cae una Torre aliada, tus Alfiles heredan el movimiento ortogonal de Torre.',
  priority: 50,
  hooks: {
    onPieceDestroyed(ctx, destroyed) {
      if (destroyed.team !== 'player' || destroyed.kind !== 'rook') return;

      const bishops = getPieces(ctx.state, { team: 'player', kind: 'bishop' });
      let upgraded = 0;

      for (const bishop of bishops) {
        if (hasPieceTag(bishop, INHERITED_ROOK_VECTORS_TAG)) continue;
        ctx.state = updatePiece(ctx.state, bishop.id, {
          tags: addPieceTag(bishop, INHERITED_ROOK_VECTORS_TAG),
        });
        upgraded += 1;
      }

      if (upgraded > 0) {
        ctx.emit({
          type: 'MUTATION_TRIGGERED',
          mutationId: 'vengeance',
          hook: 'onPieceDestroyed',
          sourcePieceId: destroyed.id,
          at: { ...destroyed.pos },
          detail: INHERITED_ROOK_VECTORS_TAG,
        });
      }
    },
  },
};
