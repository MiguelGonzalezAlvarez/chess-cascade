import { getPieceAt, getPieces } from './board';
import {
  ALL_DIRS,
  addVec,
  coordKey,
  coordsEqual,
  isInBounds,
  KNIGHT_OFFSETS,
  wrapCoord,
} from './coords';
import {
  getBaseRayModifiers,
  getPawnDirection,
  getPieceSlidingDirections,
  isSlidingPiece,
  type MoveModifierResolver,
} from './moves';
import type {
  Coord,
  GameState,
  LegalMoveModifiers,
  Piece,
  PinInfo,
  Team,
  ThreatMap,
} from './types';

function addThreat(
  attackedByCoord: Record<string, string[]>,
  threatsByPieceId: Record<string, Coord[]>,
  pieceId: string,
  coord: Coord,
): void {
  const key = coordKey(coord);
  const attackers = attackedByCoord[key] ?? [];
  if (!attackers.includes(pieceId)) {
    attackers.push(pieceId);
    attackedByCoord[key] = attackers;
  }

  const pieceThreats = threatsByPieceId[pieceId] ?? [];
  if (!pieceThreats.some((c) => coordsEqual(c, coord))) {
    pieceThreats.push({ col: coord.col, row: coord.row });
    threatsByPieceId[pieceId] = pieceThreats;
  }
}

/**
 * Computes every square attacked by `team`, respecting board topology
 * (including toroidal wrapping and optional ray modifiers from hooks).
 */
export function computeThreatMap(
  state: GameState,
  team: Team,
  modifierResolver?: MoveModifierResolver,
): ThreatMap {
  const attackedByCoord: Record<string, string[]> = {};
  const threatsByPieceId: Record<string, Coord[]> = {};
  const teamPieces = getPieces(state, { team });

  for (const piece of teamPieces) {
    threatsByPieceId[piece.id] = [];

    const baseModifiers: LegalMoveModifiers = {
      rayModifiers: getBaseRayModifiers(state),
      extraMoves: [],
    };
    const { rayModifiers } = modifierResolver
      ? modifierResolver(state, piece, baseModifiers)
      : baseModifiers;

    const toroidal = rayModifiers.toroidal;

    if (isSlidingPiece(piece.kind)) {
      const dirs = getPieceSlidingDirections(piece);
      const maxSteps = state.config.cols * state.config.rows;
      for (const dir of dirs) {
        let current: Coord = { ...piece.pos };
        let piercesLeft = rayModifiers.pierceCount;
        const visited = new Set<string>([coordKey(current)]);

        for (let step = 0; step < maxSteps; step++) {
          const rawNext = addVec(current, dir);
          let next: Coord;
          if (!isInBounds(rawNext, state.config)) {
            if (!toroidal) break;
            next = wrapCoord(rawNext, state.config);
          } else {
            next = rawNext;
          }

          if (coordsEqual(next, piece.pos) || visited.has(coordKey(next))) break;
          visited.add(coordKey(next));

          addThreat(attackedByCoord, threatsByPieceId, piece.id, next);

          const occupant = getPieceAt(state, next);
          if (occupant) {
            if (occupant.team === piece.team && rayModifiers.passThroughAllies) {
              current = next;
              continue;
            }
            if (occupant.team !== piece.team && piercesLeft > 0) {
              piercesLeft -= 1;
              current = next;
              continue;
            }
            break;
          }
          current = next;
        }
      }
      if (piece.kind === 'crystal_queen') {
        for (const offset of KNIGHT_OFFSETS) {
          const raw = addVec(piece.pos, offset);
          const target = isInBounds(raw, state.config)
            ? raw
            : toroidal
              ? wrapCoord(raw, state.config)
              : null;
          if (!target || coordsEqual(target, piece.pos)) continue;
          addThreat(attackedByCoord, threatsByPieceId, piece.id, target);
        }
      }
      continue;
    }

    if (piece.kind === 'knight' || piece.kind === 'electric_knight') {
      for (const offset of KNIGHT_OFFSETS) {
        const raw = addVec(piece.pos, offset);
        const target = isInBounds(raw, state.config)
          ? raw
          : toroidal
            ? wrapCoord(raw, state.config)
            : null;
        if (!target || coordsEqual(target, piece.pos)) continue;
        addThreat(attackedByCoord, threatsByPieceId, piece.id, target);
      }
      continue;
    }

    if (piece.kind === 'king' || piece.kind === 'false_king') {
      for (const dir of ALL_DIRS) {
        const raw = addVec(piece.pos, dir);
        const target = isInBounds(raw, state.config)
          ? raw
          : toroidal
            ? wrapCoord(raw, state.config)
            : null;
        if (!target || coordsEqual(target, piece.pos)) continue;
        addThreat(attackedByCoord, threatsByPieceId, piece.id, target);
      }
      continue;
    }

    if (piece.kind === 'pawn' || piece.kind === 'ghost_pawn') {
      const forward = getPawnDirection(piece.team);
      for (const dc of [-1, 1]) {
        const raw = { col: piece.pos.col + dc, row: piece.pos.row + forward };
        const target = isInBounds(raw, state.config)
          ? raw
          : toroidal
            ? wrapCoord(raw, state.config)
            : null;
        if (!target || coordsEqual(target, piece.pos)) continue;
        addThreat(attackedByCoord, threatsByPieceId, piece.id, target);
      }
    }
  }

  return {
    team,
    attackedByCoord,
    threatsByPieceId,
  };
}

export function getCheckingPieces(
  state: GameState,
  kingTeam: Team,
  modifierResolver?: MoveModifierResolver,
): Piece[] {
  const kings = getPieces(state, { team: kingTeam, kind: 'king' });
  if (kings.length === 0) return [];

  const opposingTeam: Team = kingTeam === 'player' ? 'enemy' : 'player';
  const threatMap = computeThreatMap(state, opposingTeam, modifierResolver);
  const attackerIds = new Set<string>();

  for (const king of kings) {
    const ids = threatMap.attackedByCoord[coordKey(king.pos)] ?? [];
    for (const id of ids) {
      attackerIds.add(id);
    }
  }

  return getPieces(state, { team: opposingTeam }).filter((p) => attackerIds.has(p.id));
}

export function isKingInCheck(
  state: GameState,
  kingTeam: Team,
  modifierResolver?: MoveModifierResolver,
): boolean {
  return getCheckingPieces(state, kingTeam, modifierResolver).length > 0;
}

/**
 * Detects tactical pins created by `attackingTeam`'s sliding pieces.
 * A pin occurs when a single defending piece blocks a sliding ray to a
 * king or equal/higher-value allied piece behind it.
 */
export function detectPins(state: GameState, attackingTeam: Team): PinInfo[] {
  const pins: PinInfo[] = [];
  const toroidal = state.activeBosses.includes('toroidal');
  const attackers = getPieces(state, { team: attackingTeam }).filter((p) => isSlidingPiece(p.kind));
  const maxSteps = Math.max(state.config.cols, state.config.rows) * 2;

  for (const pinner of attackers) {
    const dirs = getPieceSlidingDirections(pinner);
    for (const dir of dirs) {
      let current: Coord = { ...pinner.pos };
      const lineCoords: Coord[] = [{ ...pinner.pos }];
      const visited = new Set<string>([coordKey(current)]);
      let firstEnemy: Piece | null = null;

      for (let step = 0; step < maxSteps; step++) {
        const rawNext = addVec(current, dir);
        let next: Coord;
        if (!isInBounds(rawNext, state.config)) {
          if (!toroidal) break;
          next = wrapCoord(rawNext, state.config);
        } else {
          next = rawNext;
        }

        if (coordsEqual(next, pinner.pos) || visited.has(coordKey(next))) break;
        visited.add(coordKey(next));
        lineCoords.push({ ...next });

        const occupant = getPieceAt(state, next);
        if (!occupant) {
          current = next;
          continue;
        }

        if (occupant.team === attackingTeam) {
          break;
        }

        if (!firstEnemy) {
          firstEnemy = occupant;
          current = next;
          continue;
        }

        // Second defending piece behind the first forms a pin if it is a king
        // or a piece of equal or higher value.
        const isHighValueTarget =
          occupant.kind === 'king' ||
          occupant.kind === 'false_king' ||
          occupant.value >= firstEnemy.value;

        if (isHighValueTarget) {
          pins.push({
            pinnerId: pinner.id,
            pinnedId: firstEnemy.id,
            targetId: occupant.id,
            direction: { ...dir },
            lineCoords: lineCoords.map((c) => ({ ...c })),
          });
        }
        break;
      }
    }
  }

  return pins;
}
