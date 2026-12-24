import { getPieceAt, getPieceById, getPieces } from './board';
import {
  ALL_DIRS,
  addVec,
  coordKey,
  coordsEqual,
  DIAGONAL_DIRS,
  isInBounds,
  KNIGHT_OFFSETS,
  ORTHOGONAL_DIRS,
  stepWithBounce,
  wrapCoord,
} from './coords';
import type {
  CandidateMove,
  Coord,
  GameState,
  LegalMoveModifiers,
  PathSegment,
  Piece,
  PieceKind,
  RayModifiers,
  Team,
  Vec2,
} from './types';

export type MoveModifierResolver = (
  state: GameState,
  piece: Piece,
  baseModifiers: LegalMoveModifiers,
) => LegalMoveModifiers;

export const PROMOTION_OPTIONS: readonly PieceKind[] = [
  'queen',
  'crystal_queen',
  'electric_knight',
  'false_king',
  'rook',
  'bishop',
  'knight',
];

export function getPawnDirection(team: Team): number {
  return team === 'player' ? 1 : -1;
}

export function getPawnStartRow(team: Team, rows: number): number {
  return team === 'player' ? Math.min(1, rows - 1) : Math.max(rows - 2, 0);
}

export function getPromotionRow(team: Team, rows: number): number {
  return team === 'player' ? rows - 1 : 0;
}

export function getBaseRayModifiers(state: GameState): RayModifiers {
  return {
    maxBounces: 0,
    pierceCount: 0,
    toroidal: state.activeBosses.includes('toroidal'),
    passThroughAllies: false,
  };
}

export const INHERITED_ROOK_VECTORS_TAG = 'inherited_rook_vectors';

export function getSlidingDirections(kind: PieceKind): readonly Vec2[] {
  switch (kind) {
    case 'rook':
      return ORTHOGONAL_DIRS;
    case 'bishop':
      return DIAGONAL_DIRS;
    case 'queen':
    case 'crystal_queen':
      return ALL_DIRS;
    default:
      return [];
  }
}

export function getPieceSlidingDirections(piece: Piece): readonly Vec2[] {
  if (piece.kind === 'bishop' && piece.tags?.includes(INHERITED_ROOK_VECTORS_TAG)) {
    return ALL_DIRS;
  }
  return getSlidingDirections(piece.kind);
}

export function isSlidingPiece(kind: PieceKind): boolean {
  return getSlidingDirections(kind).length > 0;
}

/**
 * Traces a sliding ray from a piece along `initialDir`, honoring bounce,
 * toroidal wrapping, ally pass-through, and X-ray pierce modifiers.
 */
export function traceRayMoves(
  state: GameState,
  piece: Piece,
  initialDir: Vec2,
  modifiers: RayModifiers,
): CandidateMove[] {
  const moves: CandidateMove[] = [];
  const maxBounces = Math.max(0, Math.min(modifiers.maxBounces, state.safety.maxBounces));
  const maxSteps = state.config.cols * state.config.rows + maxBounces * 4;

  let current: Coord = { ...piece.pos };
  let dir: Vec2 = { ...initialDir };
  let bounces = 0;
  let wraps = 0;
  let piercesUsed = 0;
  const path: PathSegment[] = [];
  const piercedIds: string[] = [];
  const visitedStates = new Set<string>([`${coordKey(current)}:${dir.dx},${dir.dy}`]);

  for (let step = 0; step < maxSteps; step++) {
    const rawNext = addVec(current, dir);
    let next: Coord;
    let segmentKind: PathSegment['kind'] = 'normal';

    if (!isInBounds(rawNext, state.config)) {
      if (modifiers.toroidal) {
        next = wrapCoord(rawNext, state.config);
        wraps += 1;
        segmentKind = 'wrap';
      } else if (bounces < maxBounces) {
        const bounced = stepWithBounce(current, dir, state.config);
        if (coordsEqual(bounced.next, current)) break;
        next = bounced.next;
        dir = bounced.dir;
        bounces += 1;
        segmentKind = 'bounce';
      } else {
        break;
      }
    } else {
      next = rawNext;
    }

    // Stop looping rays back onto the moving piece's origin or repeated vector state.
    if (coordsEqual(next, piece.pos)) break;
    const visitKey = `${coordKey(next)}:${dir.dx},${dir.dy}`;
    if (visitedStates.has(visitKey)) break;
    visitedStates.add(visitKey);

    const occupant = getPieceAt(state, next);
    if (!occupant) {
      path.push({ from: { ...current }, to: { ...next }, kind: segmentKind });
      moves.push({
        pieceId: piece.id,
        from: { ...piece.pos },
        to: { ...next },
        path: path.map((seg) => ({ from: { ...seg.from }, to: { ...seg.to }, kind: seg.kind })),
        captureIds: [],
        pierceIds: [...piercedIds],
        bounces,
        wraps,
      });
      current = next;
      continue;
    }

    if (occupant.team === piece.team) {
      if (modifiers.passThroughAllies) {
        path.push({ from: { ...current }, to: { ...next }, kind: segmentKind });
        current = next;
        continue;
      }
      break;
    }

    // Enemy piece encountered.
    const canPierce = piercesUsed < modifiers.pierceCount;
    const moveSegKind: PathSegment['kind'] = canPierce ? 'pierce' : segmentKind;
    path.push({ from: { ...current }, to: { ...next }, kind: moveSegKind });

    const captureSet = [...piercedIds, occupant.id];
    moves.push({
      pieceId: piece.id,
      from: { ...piece.pos },
      to: { ...next },
      path: path.map((seg) => ({ from: { ...seg.from }, to: { ...seg.to }, kind: seg.kind })),
      captureIds: captureSet,
      pierceIds: [...piercedIds],
      bounces,
      wraps,
    });

    if (!canPierce) {
      break;
    }

    piercesUsed += 1;
    piercedIds.push(occupant.id);
    current = next;
  }

  return moves;
}

function generateStepMoves(
  state: GameState,
  piece: Piece,
  offsets: readonly Vec2[],
  segmentKind: PathSegment['kind'],
  toroidal: boolean,
): CandidateMove[] {
  const moves: CandidateMove[] = [];
  for (const offset of offsets) {
    const raw = addVec(piece.pos, offset);
    let target: Coord;
    let wraps = 0;
    let kind: PathSegment['kind'] = segmentKind;

    if (!isInBounds(raw, state.config)) {
      if (!toroidal) continue;
      target = wrapCoord(raw, state.config);
      wraps = 1;
      kind = 'wrap';
    } else {
      target = raw;
    }

    if (coordsEqual(target, piece.pos)) continue;

    const occupant = getPieceAt(state, target);
    if (occupant && occupant.team === piece.team) continue;

    moves.push({
      pieceId: piece.id,
      from: { ...piece.pos },
      to: target,
      path: [{ from: { ...piece.pos }, to: target, kind }],
      captureIds: occupant ? [occupant.id] : [],
      pierceIds: [],
      bounces: 0,
      wraps,
      ...(piece.kind === 'electric_knight' ? { tags: ['electric'] } : {}),
    });
  }
  return moves;
}

function generatePawnMoves(state: GameState, piece: Piece, toroidal: boolean): CandidateMove[] {
  const moves: CandidateMove[] = [];
  const forward = getPawnDirection(piece.team);
  const startRow = getPawnStartRow(piece.team, state.config.rows);
  const promoRow = getPromotionRow(piece.team, state.config.rows);
  const isGhost = piece.kind === 'ghost_pawn';

  const makePawnMove = (
    to: Coord,
    path: PathSegment[],
    captureIds: string[],
    wraps: number,
  ): CandidateMove => {
    const isPromotion = piece.team === 'player' && to.row === promoRow;
    return {
      pieceId: piece.id,
      from: { ...piece.pos },
      to,
      path,
      captureIds,
      pierceIds: [],
      bounces: 0,
      wraps,
      ...(isPromotion ? { promotion: 'queen' } : {}),
      ...(isGhost ? { tags: ['ghost'] } : {}),
    };
  };

  // Forward 1 step.
  const oneAhead = { col: piece.pos.col, row: piece.pos.row + forward };
  if (isInBounds(oneAhead, state.config)) {
    const blocker = getPieceAt(state, oneAhead);
    if (!blocker) {
      moves.push(
        makePawnMove(oneAhead, [{ from: { ...piece.pos }, to: oneAhead, kind: 'normal' }], [], 0),
      );

      // Forward 2 steps from starting rank if path is clear.
      if (!piece.hasMoved && piece.pos.row === startRow) {
        const twoAhead = { col: piece.pos.col, row: piece.pos.row + forward * 2 };
        if (isInBounds(twoAhead, state.config) && !getPieceAt(state, twoAhead)) {
          moves.push(
            makePawnMove(
              twoAhead,
              [
                { from: { ...piece.pos }, to: oneAhead, kind: 'normal' },
                { from: oneAhead, to: twoAhead, kind: 'normal' },
              ],
              [],
              0,
            ),
          );
        }
      }
    } else if (isGhost) {
      // Ghost pawn phases through a blocking piece if the square behind is empty.
      const behind = { col: piece.pos.col, row: piece.pos.row + forward * 2 };
      if (isInBounds(behind, state.config) && !getPieceAt(state, behind)) {
        moves.push(
          makePawnMove(
            behind,
            [
              { from: { ...piece.pos }, to: oneAhead, kind: 'pierce' },
              { from: oneAhead, to: behind, kind: 'normal' },
            ],
            [],
            0,
          ),
        );
      }
    }
  }

  // Diagonal captures.
  for (const dc of [-1, 1]) {
    const rawDiag = { col: piece.pos.col + dc, row: piece.pos.row + forward };
    let target: Coord;
    let wraps = 0;
    let kind: PathSegment['kind'] = 'normal';

    if (!isInBounds(rawDiag, state.config)) {
      if (!toroidal) continue;
      target = wrapCoord(rawDiag, state.config);
      wraps = 1;
      kind = 'wrap';
    } else {
      target = rawDiag;
    }

    const occupant = getPieceAt(state, target);
    if (occupant && occupant.team !== piece.team) {
      moves.push(
        makePawnMove(target, [{ from: { ...piece.pos }, to: target, kind }], [occupant.id], wraps),
      );
    }
  }

  return moves;
}

/**
 * Generates all legal candidate moves for a specific piece, optionally modified
 * by registered mutation hooks via `modifierResolver`.
 */
export function getLegalMovesForPiece(
  state: GameState,
  pieceId: string,
  modifierResolver?: MoveModifierResolver,
): CandidateMove[] {
  const piece = getPieceById(state, pieceId);
  if (!piece) return [];

  const baseModifiers: LegalMoveModifiers = {
    rayModifiers: getBaseRayModifiers(state),
    extraMoves: [],
  };
  const modifiers = modifierResolver
    ? modifierResolver(state, piece, baseModifiers)
    : baseModifiers;

  const { rayModifiers, extraMoves } = modifiers;
  let moves: CandidateMove[] = [];

  if (isSlidingPiece(piece.kind)) {
    for (const dir of getPieceSlidingDirections(piece)) {
      moves.push(...traceRayMoves(state, piece, dir, rayModifiers));
    }
    if (piece.kind === 'crystal_queen') {
      moves.push(...generateStepMoves(state, piece, KNIGHT_OFFSETS, 'jump', rayModifiers.toroidal));
    }
  } else if (piece.kind === 'knight' || piece.kind === 'electric_knight') {
    moves = generateStepMoves(state, piece, KNIGHT_OFFSETS, 'jump', rayModifiers.toroidal);
  } else if (piece.kind === 'king' || piece.kind === 'false_king') {
    moves = generateStepMoves(state, piece, ALL_DIRS, 'normal', rayModifiers.toroidal);
  } else if (piece.kind === 'pawn' || piece.kind === 'ghost_pawn') {
    moves = generatePawnMoves(state, piece, rayModifiers.toroidal);
  }

  if (extraMoves.length > 0) {
    moves = [...moves, ...extraMoves];
  }

  // Deduplicate identical destination moves, preferring fewer bounces/wraps.
  const bestByDest = new Map<string, CandidateMove>();
  for (const move of moves) {
    const key = coordKey(move.to);
    const existing = bestByDest.get(key);
    if (!existing) {
      bestByDest.set(key, move);
      continue;
    }
    const existingScore = existing.captureIds.length * 100 - existing.bounces - existing.wraps;
    const candidateScore = move.captureIds.length * 100 - move.bounces - move.wraps;
    if (candidateScore > existingScore) {
      bestByDest.set(key, move);
    }
  }

  return [...bestByDest.values()];
}

export function getAllLegalMoves(
  state: GameState,
  team: Team,
  modifierResolver?: MoveModifierResolver,
): CandidateMove[] {
  const moves: CandidateMove[] = [];
  for (const piece of getPieces(state, { team })) {
    moves.push(...getLegalMovesForPiece(state, piece.id, modifierResolver));
  }
  return moves;
}
