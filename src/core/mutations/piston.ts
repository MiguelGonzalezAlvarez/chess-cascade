import { getPieceAt, getPieces, movePiece } from '../board';
import { isInBounds } from '../coords';
import { awardGold, destroyPieceWithHooks } from '../engine';
import { getPawnDirection } from '../moves';
import { triggerMutantArrivalEffects } from '../promotion';
import { applyTileEffectOnEnter } from '../tiles';
import type { MutationDef } from '../types';

/**
 * M3 #22 — Contagio de Movimiento (Pistón).
 * When a player pawn captures diagonally, all other allied pieces in the same
 * column advance 1 square toward the enemy (if unoccupied), triggering tile
 * effects and pawn promotions when reached.
 */
export const pistonMutation: MutationDef = {
  id: 'piston',
  name: 'Contagio de Movimiento',
  description:
    'Cuando un peón captura en diagonal, las piezas aliadas de esa columna avanzan 1 casilla.',
  priority: 30,
  hooks: {
    onAfterMove(ctx, move, piece) {
      if (piece.team !== 'player') return;
      if (piece.kind !== 'pawn' && piece.kind !== 'ghost_pawn') return;
      if (move.from.col === move.to.col || move.captureIds.length === 0) return;

      const forward = getPawnDirection('player');
      const col = move.to.col;

      // Sort front-most first so stacked allies advance cleanly like a piston.
      const columnAllies = getPieces(ctx.state, { team: 'player' })
        .filter((ally) => ally.id !== piece.id && ally.pos.col === col)
        .sort((a, b) => (forward > 0 ? b.pos.row - a.pos.row : a.pos.row - b.pos.row));

      let pushedCount = 0;
      for (const allySnapshot of columnAllies) {
        const currentAlly = getPieceAt(ctx.state, allySnapshot.pos);
        if (!currentAlly || currentAlly.id !== allySnapshot.id) continue;

        const dest = { col: currentAlly.pos.col, row: currentAlly.pos.row + forward };
        if (!isInBounds(dest, ctx.state.config)) continue;
        if (getPieceAt(ctx.state, dest)) continue;

        const from = { col: currentAlly.pos.col, row: currentAlly.pos.row };
        ctx.state = movePiece(ctx.state, currentAlly.id, dest);
        pushedCount += 1;

        ctx.emit({
          type: 'PIECE_PUSHED',
          pieceId: currentAlly.id,
          from,
          to: dest,
          sourceId: piece.id,
        });

        triggerMutantArrivalEffects(ctx, currentAlly.id, dest);

        applyTileEffectOnEnter(
          ctx,
          currentAlly.id,
          dest,
          { dx: 0, dy: forward },
          {
            destroyPiece: destroyPieceWithHooks,
            awardGold,
          },
        );
      }

      if (pushedCount > 0) {
        ctx.emit({
          type: 'MUTATION_TRIGGERED',
          mutationId: 'piston',
          hook: 'onAfterMove',
          sourcePieceId: piece.id,
          at: { ...move.to },
          detail: `pushed:${pushedCount}`,
        });
      }
    },
  },
};
