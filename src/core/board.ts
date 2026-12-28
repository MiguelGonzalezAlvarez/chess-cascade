import { coordKey, isInBounds } from './coords';
import {
  type BoardConfig,
  type BossModifierId,
  DEFAULT_BOARD_CONFIG,
  DEFAULT_SAFETY_LIMITS,
  type GameState,
  type Piece,
  type PieceKind,
  type PieceMaterial,
  type PlayerStats,
  type RoomObjective,
  type SafetyLimits,
  type Team,
  type TileState,
} from './types';

export interface CreateInitialStateOptions {
  readonly config?: BoardConfig;
  readonly pieces: readonly Piece[];
  readonly tiles?: readonly TileState[];
  readonly activeMutations?: readonly string[];
  readonly activeBosses?: readonly BossModifierId[];
  readonly turn?: number;
  readonly movesRemaining?: number;
  readonly gold?: number;
  readonly checkRewardsUsed?: number;
  readonly altarRewardsUsed?: number;
  readonly safety?: Partial<SafetyLimits>;
  readonly rngState?: number;
  readonly roomObjective?: RoomObjective;
}

export const INITIAL_PLAYER_STATS: PlayerStats = {
  captures: 0,
  piecesLost: 0,
  checksDelivered: 0,
  maxChainLength: 0,
  totalGoldEarned: 0,
  roomsCleared: 0,
};

export const PIECE_BASE_VALUES: Readonly<Record<PieceKind, number>> = {
  pawn: 1,
  ghost_pawn: 2,
  knight: 3,
  electric_knight: 4,
  bishop: 3,
  rook: 5,
  false_king: 5,
  queen: 9,
  crystal_queen: 10,
  king: 100,
};

export function createPiece(params: {
  readonly id: string;
  readonly kind: PieceKind;
  readonly team: Team;
  readonly col: number;
  readonly row: number;
  readonly material?: PieceMaterial;
  readonly hp?: number;
  readonly maxHp?: number;
  readonly hasMoved?: boolean;
  readonly value?: number;
  readonly tags?: readonly string[];
}): Piece {
  const material = params.material ?? 'normal';
  const defaultHp = material === 'reinforced' ? 2 : 1;
  const maxHp = params.maxHp ?? defaultHp;
  const hp = params.hp ?? maxHp;
  return {
    id: params.id,
    kind: params.kind,
    team: params.team,
    pos: { col: params.col, row: params.row },
    material,
    hp,
    maxHp,
    hasMoved: params.hasMoved ?? false,
    value: params.value ?? PIECE_BASE_VALUES[params.kind],
    ...(params.tags ? { tags: [...params.tags] } : {}),
  };
}

export function createEmptyGrid(config: BoardConfig): (string | null)[][] {
  return Array.from({ length: config.rows }, () => Array<string | null>(config.cols).fill(null));
}

export function rebuildBoardGrid(
  pieces: readonly Piece[],
  config: BoardConfig,
): readonly (readonly (string | null)[])[] {
  const grid = createEmptyGrid(config);
  for (const piece of pieces) {
    if (!isInBounds(piece.pos, config)) {
      throw new Error(
        `Piece "${piece.id}" at (${piece.pos.col},${piece.pos.row}) is out of bounds for ${config.cols}x${config.rows} board`,
      );
    }
    const row = grid[piece.pos.row];
    if (!row) continue;
    if (row[piece.pos.col] !== null) {
      throw new Error(
        `Board collision at (${piece.pos.col},${piece.pos.row}) involving piece "${piece.id}"`,
      );
    }
    row[piece.pos.col] = piece.id;
  }
  return grid;
}

export function createInitialState(options: CreateInitialStateOptions): GameState {
  const config: BoardConfig = options.config
    ? { cols: options.config.cols, rows: options.config.rows }
    : { ...DEFAULT_BOARD_CONFIG };

  if (config.cols < 2 || config.rows < 2) {
    throw new Error(`Invalid board size ${config.cols}x${config.rows}; minimum is 2x2`);
  }

  const pieces = options.pieces.map((p) => ({
    ...p,
    pos: { col: p.pos.col, row: p.pos.row },
    ...(p.tags ? { tags: [...p.tags] } : {}),
  }));

  const seenIds = new Set<string>();
  for (const p of pieces) {
    if (seenIds.has(p.id)) {
      throw new Error(`Duplicate piece id: "${p.id}"`);
    }
    seenIds.add(p.id);
  }

  const tiles: Record<string, TileState> = {};
  if (options.tiles) {
    for (const tile of options.tiles) {
      if (!isInBounds(tile.coord, config)) {
        throw new Error(
          `Tile at (${tile.coord.col},${tile.coord.row}) is out of bounds for ${config.cols}x${config.rows} board`,
        );
      }
      tiles[coordKey(tile.coord)] = {
        ...tile,
        coord: { col: tile.coord.col, row: tile.coord.row },
        ...(tile.metadata ? { metadata: { ...tile.metadata } } : {}),
      };
    }
  }

  const safety: SafetyLimits = {
    maxBounces: options.safety?.maxBounces ?? DEFAULT_SAFETY_LIMITS.maxBounces,
    maxEventsPerTurn: options.safety?.maxEventsPerTurn ?? DEFAULT_SAFETY_LIMITS.maxEventsPerTurn,
    maxCheckRewardsPerRoom:
      options.safety?.maxCheckRewardsPerRoom ?? DEFAULT_SAFETY_LIMITS.maxCheckRewardsPerRoom,
    maxChainDepth: options.safety?.maxChainDepth ?? DEFAULT_SAFETY_LIMITS.maxChainDepth,
  };

  return {
    board: rebuildBoardGrid(pieces, config),
    config,
    pieces,
    tiles,
    activeMutations: [...(options.activeMutations ?? [])],
    activeBosses: [...(options.activeBosses ?? [])],
    turn: options.turn ?? 1,
    movesRemaining: options.movesRemaining ?? 12,
    gold: options.gold ?? 0,
    checkRewardsUsed: options.checkRewardsUsed ?? 0,
    altarRewardsUsed: options.altarRewardsUsed ?? 0,
    status: 'playing',
    enemyIntent: null,
    safety,
    rngState: (options.rngState ?? 0x1337c0de) >>> 0,
    eventCountThisTurn: 0,
    roomObjective: options.roomObjective ?? 'eliminate_king',
    playerStats: { ...INITIAL_PLAYER_STATS },
  };
}

export function cloneState(state: GameState): GameState {
  const tiles: Record<string, TileState> = {};
  for (const [key, tile] of Object.entries(state.tiles)) {
    tiles[key] = {
      ...tile,
      coord: { col: tile.coord.col, row: tile.coord.row },
      ...(tile.metadata ? { metadata: { ...tile.metadata } } : {}),
    };
  }

  return {
    ...state,
    config: { cols: state.config.cols, rows: state.config.rows },
    board: state.board.map((row) => [...row]),
    pieces: state.pieces.map((p) => ({
      ...p,
      pos: { col: p.pos.col, row: p.pos.row },
      ...(p.tags ? { tags: [...p.tags] } : {}),
    })),
    tiles,
    activeMutations: [...state.activeMutations],
    activeBosses: [...state.activeBosses],
    safety: { ...state.safety },
    playerStats: { ...state.playerStats },
    enemyIntent: state.enemyIntent
      ? {
          ...state.enemyIntent,
          move: {
            ...state.enemyIntent.move,
            from: { ...state.enemyIntent.move.from },
            to: { ...state.enemyIntent.move.to },
            path: state.enemyIntent.move.path.map((seg) => ({
              from: { ...seg.from },
              to: { ...seg.to },
              kind: seg.kind,
            })),
            captureIds: [...state.enemyIntent.move.captureIds],
            pierceIds: [...state.enemyIntent.move.pierceIds],
            ...(state.enemyIntent.move.tags ? { tags: [...state.enemyIntent.move.tags] } : {}),
          },
        }
      : null,
    ...(state.pendingPromotion
      ? {
          pendingPromotion: {
            pieceId: state.pendingPromotion.pieceId,
            coord: { ...state.pendingPromotion.coord },
            options: [...state.pendingPromotion.options],
          },
        }
      : {}),
  };
}

export function getPieceById(state: GameState, pieceId: string): Piece | undefined {
  return state.pieces.find((p) => p.id === pieceId);
}

export function getPieceAt(state: GameState, coord: { col: number; row: number }): Piece | null {
  if (!isInBounds(coord, state.config)) return null;
  const pieceId = state.board[coord.row]?.[coord.col] ?? null;
  if (!pieceId) return null;
  return getPieceById(state, pieceId) ?? null;
}

export function isOccupied(state: GameState, coord: { col: number; row: number }): boolean {
  return getPieceAt(state, coord) !== null;
}

export interface PieceFilter {
  readonly team?: Team;
  readonly kind?: PieceKind;
  readonly material?: PieceMaterial;
}

export function getPieces(state: GameState, filter?: PieceFilter): Piece[] {
  if (!filter) return [...state.pieces];
  return state.pieces.filter((p) => {
    if (filter.team !== undefined && p.team !== filter.team) return false;
    if (filter.kind !== undefined && p.kind !== filter.kind) return false;
    if (filter.material !== undefined && p.material !== filter.material) return false;
    return true;
  });
}

export function getTile(state: GameState, coord: { col: number; row: number }): TileState {
  const existing = state.tiles[coordKey(coord)];
  if (existing) return existing;
  return { coord: { col: coord.col, row: coord.row }, kind: 'normal' };
}

export function setTile(state: GameState, tile: TileState): GameState {
  if (!isInBounds(tile.coord, state.config)) {
    throw new Error(`Cannot set tile outside board bounds: (${tile.coord.col},${tile.coord.row})`);
  }
  const key = coordKey(tile.coord);
  const nextTiles: Record<string, TileState> = { ...state.tiles };
  if (tile.kind === 'normal' && tile.charges === undefined && !tile.metadata) {
    delete nextTiles[key];
  } else {
    nextTiles[key] = {
      ...tile,
      coord: { col: tile.coord.col, row: tile.coord.row },
      ...(tile.metadata ? { metadata: { ...tile.metadata } } : {}),
    };
  }
  return { ...state, tiles: nextTiles };
}

export function placePiece(state: GameState, piece: Piece): GameState {
  if (!isInBounds(piece.pos, state.config)) {
    throw new Error(`Cannot place piece "${piece.id}" out of bounds`);
  }
  if (state.pieces.some((p) => p.id === piece.id)) {
    throw new Error(`Piece id "${piece.id}" already exists on the board`);
  }
  if (isOccupied(state, piece.pos)) {
    throw new Error(`Square (${piece.pos.col},${piece.pos.row}) is already occupied`);
  }
  const nextPieces = [
    ...state.pieces,
    {
      ...piece,
      pos: { col: piece.pos.col, row: piece.pos.row },
      ...(piece.tags ? { tags: [...piece.tags] } : {}),
    },
  ];
  return {
    ...state,
    pieces: nextPieces,
    board: rebuildBoardGrid(nextPieces, state.config),
  };
}

export function removePiece(state: GameState, pieceId: string): GameState {
  const nextPieces = state.pieces.filter((p) => p.id !== pieceId);
  if (nextPieces.length === state.pieces.length) return state;
  return {
    ...state,
    pieces: nextPieces,
    board: rebuildBoardGrid(nextPieces, state.config),
  };
}

export function updatePiece(
  state: GameState,
  pieceId: string,
  patch: Partial<Omit<Piece, 'id'>>,
): GameState {
  const index = state.pieces.findIndex((p) => p.id === pieceId);
  if (index === -1) return state;
  const current = state.pieces[index];
  if (!current) return state;

  const updated: Piece = {
    ...current,
    ...patch,
    pos: patch.pos ? { col: patch.pos.col, row: patch.pos.row } : { ...current.pos },
    ...(patch.tags ? { tags: [...patch.tags] } : current.tags ? { tags: [...current.tags] } : {}),
  };

  const nextPieces = [...state.pieces];
  nextPieces[index] = updated;
  return {
    ...state,
    pieces: nextPieces,
    board: patch.pos ? rebuildBoardGrid(nextPieces, state.config) : state.board,
  };
}

export function movePiece(
  state: GameState,
  pieceId: string,
  to: { col: number; row: number },
): GameState {
  if (!isInBounds(to, state.config)) {
    throw new Error(`Cannot move piece "${pieceId}" out of bounds to (${to.col},${to.row})`);
  }
  const occupant = getPieceAt(state, to);
  if (occupant && occupant.id !== pieceId) {
    throw new Error(
      `Destination (${to.col},${to.row}) is occupied by "${occupant.id}"; remove target before moving`,
    );
  }
  return updatePiece(state, pieceId, { pos: to, hasMoved: true });
}
