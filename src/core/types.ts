/**
 * Stable core type contracts shared across Milestones M1–M6.
 *
 * INVARIANT: This module MUST remain pure TypeScript with zero imports
 * from React, DOM APIs, or audio/browser globals.
 */

export interface Coord {
  readonly col: number;
  readonly row: number;
}

export interface Vec2 {
  readonly dx: number;
  readonly dy: number;
}

export type Team = 'player' | 'enemy';

export type StandardPieceKind = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';

export type MutantPieceKind = 'crystal_queen' | 'electric_knight' | 'false_king' | 'ghost_pawn';

export type PieceKind = StandardPieceKind | MutantPieceKind;

export type PieceMaterial = 'normal' | 'golden' | 'reinforced' | 'volatile';

export interface Piece {
  readonly id: string;
  readonly kind: PieceKind;
  readonly team: Team;
  readonly pos: Coord;
  readonly material: PieceMaterial;
  readonly hp: number;
  readonly maxHp: number;
  readonly hasMoved: boolean;
  readonly value: number;
  readonly tags?: readonly string[];
}

export type TileKind = 'normal' | 'trampoline' | 'altar' | 'electrified' | 'burning' | 'golden';

export interface TileState {
  readonly coord: Coord;
  readonly kind: TileKind;
  readonly charges?: number;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface BoardConfig {
  readonly cols: number;
  readonly rows: number;
}

export const DEFAULT_BOARD_CONFIG: BoardConfig = {
  cols: 6,
  rows: 6,
};

export type BossModifierId =
  'lateral_gravity_left' | 'lateral_gravity_right' | 'toroidal' | 'mirror';

export interface SafetyLimits {
  readonly maxBounces: number;
  readonly maxEventsPerTurn: number;
  readonly maxCheckRewardsPerRoom: number;
  readonly maxChainDepth: number;
}

export const DEFAULT_SAFETY_LIMITS: SafetyLimits = {
  maxBounces: 10,
  maxEventsPerTurn: 50,
  maxCheckRewardsPerRoom: 3,
  maxChainDepth: 12,
};

export type RoomObjective = 'eliminate_king' | 'clear_board';

export type GameStatus = 'playing' | 'awaiting_promotion' | 'victory' | 'defeat';

export type PathSegmentKind = 'normal' | 'bounce' | 'wrap' | 'pierce' | 'push' | 'jump';

export interface PathSegment {
  readonly from: Coord;
  readonly to: Coord;
  readonly kind: PathSegmentKind;
}

export interface CandidateMove {
  readonly pieceId: string;
  readonly from: Coord;
  readonly to: Coord;
  readonly path: readonly PathSegment[];
  readonly captureIds: readonly string[];
  readonly pierceIds: readonly string[];
  readonly bounces: number;
  readonly wraps: number;
  readonly promotion?: PieceKind;
  readonly tags?: readonly string[];
}

export interface RayModifiers {
  readonly maxBounces: number;
  readonly pierceCount: number;
  readonly toroidal: boolean;
  readonly passThroughAllies: boolean;
}

export interface ThreatMap {
  readonly team: Team;
  readonly attackedByCoord: Readonly<Record<string, readonly string[]>>;
  readonly threatsByPieceId: Readonly<Record<string, readonly Coord[]>>;
}

export interface PinInfo {
  readonly pinnerId: string;
  readonly pinnedId: string;
  readonly targetId: string;
  readonly direction: Vec2;
  readonly lineCoords: readonly Coord[];
}

export interface PendingPromotion {
  readonly pieceId: string;
  readonly coord: Coord;
  readonly options: readonly PieceKind[];
}

export interface EnemyIntent {
  readonly pieceId: string;
  readonly move: CandidateMove;
  readonly reason: 'capture_king' | 'capture_piece' | 'check' | 'advance' | 'reposition';
}

export interface PlayerStats {
  readonly captures: number;
  readonly piecesLost: number;
  readonly checksDelivered: number;
  readonly maxChainLength: number;
  readonly totalGoldEarned: number;
  readonly roomsCleared: number;
}

/**
 * Discriminated union of every simulation event across M1–M6.
 * The UI and Web Audio layers replay these strictly in order.
 */
export type GameEvent =
  | {
      readonly type: 'MOVE_STARTED';
      readonly pieceId: string;
      readonly team: Team;
      readonly from: Coord;
      readonly to: Coord;
    }
  | {
      readonly type: 'STEP';
      readonly pieceId: string;
      readonly from: Coord;
      readonly to: Coord;
    }
  | {
      readonly type: 'BOUNCE';
      readonly pieceId: string;
      readonly at: Coord;
      readonly newDir: Vec2;
      readonly bounceIndex: number;
    }
  | {
      readonly type: 'WRAP_AROUND';
      readonly pieceId: string;
      readonly from: Coord;
      readonly to: Coord;
    }
  | {
      readonly type: 'CAPTURE';
      readonly attackerId: string;
      readonly targetId: string;
      readonly at: Coord;
      readonly targetKind: PieceKind;
      readonly targetMaterial: PieceMaterial;
    }
  | {
      readonly type: 'PIERCE';
      readonly attackerId: string;
      readonly targetId: string;
      readonly at: Coord;
    }
  | {
      readonly type: 'PIN_DETECTED';
      readonly pin: PinInfo;
    }
  | {
      readonly type: 'PIN_DETONATED';
      readonly pin: PinInfo;
      readonly affectedIds: readonly string[];
    }
  | {
      readonly type: 'EXPLOSION';
      readonly sourceId: string;
      readonly center: Coord;
      readonly radius: number;
      readonly coords: readonly Coord[];
      readonly affectedIds: readonly string[];
    }
  | {
      readonly type: 'CHECK_TRIGGERED';
      readonly targetKingId: string;
      readonly targetTeam: Team;
      readonly attackerIds: readonly string[];
    }
  | {
      readonly type: 'CHECK_REWARD';
      readonly kingId: string;
      readonly rewardGold: number;
      readonly bonusMoves: number;
      readonly countUsed: number;
      readonly maxAllowed: number;
    }
  | {
      readonly type: 'TILE_MODIFIED';
      readonly coord: Coord;
      readonly previousKind: TileKind;
      readonly nextKind: TileKind;
    }
  | {
      readonly type: 'TILE_TRIGGERED';
      readonly coord: Coord;
      readonly kind: TileKind;
      readonly pieceId: string;
    }
  | {
      readonly type: 'PIECE_PUSHED';
      readonly pieceId: string;
      readonly from: Coord;
      readonly to: Coord;
      readonly sourceId: string;
      readonly collidedWithId?: string;
    }
  | {
      readonly type: 'PIECE_DESTROYED';
      readonly pieceId: string;
      readonly kind: PieceKind;
      readonly team: Team;
      readonly at: Coord;
      readonly cause:
        | 'capture'
        | 'explosion'
        | 'pin_detonation'
        | 'tile'
        | 'push_collision'
        | 'altar'
        | 'effect';
    }
  | {
      readonly type: 'GRAVITY_SLIDE';
      readonly pieceId: string;
      readonly from: Coord;
      readonly to: Coord;
      readonly direction: 'left' | 'right';
    }
  | {
      readonly type: 'MIRROR_SPAWN';
      readonly sourcePieceId: string;
      readonly spawnedPieceId: string;
      readonly at: Coord;
    }
  | {
      readonly type: 'PROMOTION_REQUIRED';
      readonly pieceId: string;
      readonly at: Coord;
      readonly options: readonly PieceKind[];
    }
  | {
      readonly type: 'PROMOTION_APPLIED';
      readonly pieceId: string;
      readonly fromKind: PieceKind;
      readonly toKind: PieceKind;
      readonly at: Coord;
    }
  | {
      readonly type: 'ALTAR_CREATED';
      readonly coord: Coord;
      readonly sourceId?: string;
    }
  | {
      readonly type: 'GOLD_EARNED';
      readonly amount: number;
      readonly totalGold: number;
      readonly source:
        | 'capture'
        | 'golden_piece'
        | 'golden_tile'
        | 'check_reward'
        | 'altar_sacrifice'
        | 'room_clear'
        | 'mutation';
      readonly at?: Coord;
    }
  | {
      readonly type: 'MUTATION_TRIGGERED';
      readonly mutationId: string;
      readonly hook: keyof MutationHooks;
      readonly sourcePieceId?: string;
      readonly at?: Coord;
      readonly detail?: string;
    }
  | {
      readonly type: 'ENEMY_TURN_START';
      readonly turn: number;
    }
  | {
      readonly type: 'ENEMY_MOVE';
      readonly pieceId: string;
      readonly from: Coord;
      readonly to: Coord;
      readonly capturedPieceId?: string;
    }
  | {
      readonly type: 'CHAIN_CAP_REACHED';
      readonly limit: keyof SafetyLimits;
      readonly value: number;
    }
  | {
      readonly type: 'VICTORY';
      readonly turn: number;
      readonly objective: RoomObjective;
    }
  | {
      readonly type: 'DEFEAT';
      readonly turn: number;
      readonly reason: 'king_lost' | 'out_of_moves';
    };

export type GameEventType = GameEvent['type'];

/**
 * Complete immutable snapshot of a tactical room battle.
 */
export interface GameState {
  readonly board: readonly (readonly (string | null)[])[];
  readonly config: BoardConfig;
  readonly pieces: readonly Piece[];
  readonly tiles: Readonly<Record<string, TileState>>;
  readonly activeMutations: readonly string[];
  readonly activeBosses: readonly BossModifierId[];
  readonly turn: number;
  readonly movesRemaining: number;
  readonly gold: number;
  readonly checkRewardsUsed: number;
  readonly altarRewardsUsed?: number;
  readonly status: GameStatus;
  readonly pendingPromotion?: PendingPromotion;
  readonly enemyIntent: EnemyIntent | null;
  readonly safety: SafetyLimits;
  readonly rngState: number;
  readonly eventCountThisTurn: number;
  readonly roomObjective: RoomObjective;
  readonly playerStats: PlayerStats;
}

export interface SimulationResult {
  readonly move: CandidateMove;
  readonly events: readonly GameEvent[];
  readonly previewState: GameState;
  readonly capturedIds: readonly string[];
  readonly destroyedIds: readonly string[];
  readonly pinsDetected: readonly PinInfo[];
  readonly enemyThreats: ThreatMap;
  readonly playerThreats: ThreatMap;
  readonly givesCheck: boolean;
  readonly capReached: boolean;
  readonly isDryRun: boolean;
}

export interface ExecuteMoveResult {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly result: SimulationResult;
}

/**
 * Context passed to mutation hooks during move generation and execution.
 */
export interface HookContext {
  state: GameState;
  readonly events: GameEvent[];
  chainDepth: number;
  readonly emit: (event: GameEvent) => boolean;
  readonly nextRandom: () => number;
  readonly isDryRun: boolean;
}

export interface LegalMoveModifiers {
  rayModifiers: RayModifiers;
  extraMoves: CandidateMove[];
}

export interface MutationHooks {
  readonly onCalculateLegalMoves?: (
    ctx: HookContext,
    piece: Piece,
    modifiers: LegalMoveModifiers,
  ) => void;
  readonly onBeforeMove?: (
    ctx: HookContext,
    move: CandidateMove,
    piece: Piece,
  ) => CandidateMove | undefined;
  readonly onAfterMove?: (ctx: HookContext, move: CandidateMove, piece: Piece) => void;
  readonly onCapture?: (ctx: HookContext, attacker: Piece, captured: Piece, at: Coord) => void;
  readonly onPieceDestroyed?: (
    ctx: HookContext,
    destroyed: Piece,
    cause: Extract<GameEvent, { type: 'PIECE_DESTROYED' }>['cause'],
    sourceId?: string,
  ) => void;
  readonly onTurnEnd?: (ctx: HookContext) => void;
  readonly onCheck?: (ctx: HookContext, king: Piece, attackerIds: readonly string[]) => void;
  readonly onPromote?: (
    ctx: HookContext,
    piece: Piece,
    fromKind: PieceKind,
    toKind: PieceKind,
  ) => void;
}

export interface MutationDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly priority: number;
  readonly hooks: MutationHooks;
}

export interface RoomState {
  readonly act: number;
  readonly roomIndex: number;
  readonly encounterId: string;
  readonly objective: RoomObjective;
  readonly moveLimit: number;
  readonly bossModifiers: readonly BossModifierId[];
  readonly cleared: boolean;
}

export interface RunState {
  readonly seed: number;
  readonly rngState: number;
  readonly act: number;
  readonly roomIndex: number;
  readonly gold: number;
  readonly roster: readonly Piece[];
  readonly activeMutations: readonly string[];
  readonly currentRoom: RoomState | null;
  readonly completedRoomIds: readonly string[];
  readonly status: 'active' | 'reward' | 'victory' | 'defeat';
  readonly stats: PlayerStats;
}

export interface PiecePlacementSpec {
  readonly id: string;
  readonly kind: PieceKind;
  readonly team: Team;
  readonly pos: Coord;
  readonly material?: PieceMaterial;
}

export interface EncounterDef {
  readonly id: string;
  readonly name: string;
  readonly act: number;
  readonly isBoss: boolean;
  readonly config: BoardConfig;
  readonly objective: RoomObjective;
  readonly moveLimit: number;
  readonly bossModifiers: readonly BossModifierId[];
  readonly tiles: readonly TileState[];
  readonly enemies: readonly PiecePlacementSpec[];
  readonly rewardGold: number;
}

export type RewardOption =
  | {
      readonly kind: 'mutation';
      readonly id: string;
      readonly mutationId: string;
      readonly label: string;
      readonly description: string;
      readonly cost: number;
    }
  | {
      readonly kind: 'piece_upgrade';
      readonly id: string;
      readonly targetKind: PieceKind;
      readonly material: PieceMaterial;
      readonly label: string;
      readonly description: string;
      readonly cost: number;
    }
  | {
      readonly kind: 'recruit';
      readonly id: string;
      readonly pieceKind: PieceKind;
      readonly material: PieceMaterial;
      readonly label: string;
      readonly description: string;
      readonly cost: number;
    }
  | {
      readonly kind: 'gold';
      readonly id: string;
      readonly amount: number;
      readonly label: string;
      readonly description: string;
      readonly cost: 0;
    };

export interface PieceCatalogEntry {
  readonly kind: PieceKind;
  readonly name: string;
  readonly description: string;
  readonly isMutant: boolean;
  readonly baseHp: number;
  readonly baseValue: number;
  readonly symbol: string;
}

export interface MutationCatalogEntry {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly rarity: 'common' | 'rare' | 'boss';
  readonly cost: number;
  readonly tags: readonly string[];
}

export interface BossCatalogEntry {
  readonly id: BossModifierId;
  readonly name: string;
  readonly description: string;
  readonly act: number;
}

export interface TileCatalogEntry {
  readonly kind: TileKind;
  readonly name: string;
  readonly description: string;
  readonly colorToken: string;
}
