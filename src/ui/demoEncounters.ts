import { computeEnemyTurn, createInitialState, createPiece } from '../core';
import type {
  BossModifierId,
  EncounterDef,
  GameState,
  Piece,
  PieceKind,
  PieceMaterial,
  RewardOption,
  TileKind,
} from '../core/types';

/**
 * Local showcase encounters and Spanish UI labels used during M2 so the game
 * is 100% playable end-to-end before M4 `src/data/*` catalogs merge.
 * Zero simulation rules live here — everything flows through `src/core`.
 */

export interface PieceUiMeta {
  readonly label: string;
  readonly shortDesc: string;
}

export const PIECE_UI_META: Readonly<Record<PieceKind, PieceUiMeta>> = {
  king: { label: 'Rey', shortDesc: 'Pieza vital. Si cae, pierdes la sala.' },
  queen: { label: 'Dama', shortDesc: 'Deslizamiento ortogonal y diagonal.' },
  rook: { label: 'Torre', shortDesc: 'Deslizamiento ortogonal de largo alcance.' },
  bishop: { label: 'Alfil', shortDesc: 'Deslizamiento diagonal preciso.' },
  knight: { label: 'Caballo', shortDesc: 'Salto en L sobre obstáculos.' },
  pawn: { label: 'Peón', shortDesc: 'Avanza al frente y corona en mutante.' },
  crystal_queen: {
    label: 'Dama de Cristal',
    shortDesc: 'Alto alcance geométrico. Se quiebra tras 2 capturas.',
  },
  electric_knight: {
    label: 'Caballo Eléctrico',
    shortDesc: 'Salto en L que electrifica las casillas adyacentes.',
  },
  false_king: {
    label: 'Falso Rey',
    shortDesc: 'Señuelo táctico que atrae enemigos sin arriesgar derrota.',
  },
  ghost_pawn: {
    label: 'Peón Fantasma',
    shortDesc: 'Atraviesa bloqueadores al avanzar por la columna.',
  },
};

export const MATERIAL_UI_META: Readonly<Record<PieceMaterial, string>> = {
  normal: 'Estándar',
  golden: 'Dorada',
  reinforced: 'Reforzada',
  volatile: 'Volátil',
};

export const TILE_UI_META: Readonly<
  Record<TileKind, { readonly label: string; readonly color: string }>
> = {
  normal: { label: 'Normal', color: '#64748b' },
  trampoline: { label: 'Trampolín', color: '#34d399' },
  altar: { label: 'Altar', color: '#c084fc' },
  electrified: { label: 'Electrificada', color: '#38bdf8' },
  burning: { label: 'En llamas', color: '#fb923c' },
  golden: { label: 'Dorada', color: '#facc15' },
};

export const BOSS_UI_META: Readonly<
  Record<BossModifierId, { readonly label: string; readonly desc: string }>
> = {
  lateral_gravity_left: {
    label: 'Gravedad Lateral ←',
    desc: 'Al final del turno las piezas deslizan hacia la izquierda.',
  },
  lateral_gravity_right: {
    label: 'Gravedad Lateral →',
    desc: 'Al final del turno las piezas deslizan hacia la derecha.',
  },
  toroidal: {
    label: 'Tablero Toroidal',
    desc: 'Los bordes opuestos están conectados mediante portales.',
  },
  mirror: {
    label: 'Arena Espejo',
    desc: 'Capturas generan ecos fantasma en simetría horizontal.',
  },
};

export const MUTATION_UI_META: Readonly<
  Record<string, { readonly name: string; readonly desc: string }>
> = {
  billiard: { name: 'Billar', desc: 'Las deslizantes rebotan en los bordes del tablero.' },
  xray: { name: 'Rayos X', desc: 'Los ataques en línea perforan piezas enemigas.' },
  pin_bomb: { name: 'Clavada Explosiva', desc: 'Detona clavadas en reacciones en cadena.' },
  piston: { name: 'Pistón', desc: 'Capturar con peón empuja su columna hacia adelante.' },
  vengeance: {
    name: 'Venganza Póstuma',
    desc: 'Al caer una torre, los alfiles heredan sus vectores.',
  },
};

export interface DemoEncounterBundle {
  readonly encounter: EncounterDef;
  readonly playerPieces: readonly Piece[];
  readonly subtitle: string;
}

export const DEMO_ENCOUNTERS: readonly DemoEncounterBundle[] = [
  {
    subtitle: 'Sala 1 · Acorrala al Rey enemigo y prueba la coronación del peón.',
    encounter: {
      id: 'demo-act1-pin',
      name: 'Cámara de Clavada',
      act: 1,
      isBoss: false,
      config: { cols: 6, rows: 6 },
      objective: 'eliminate_king',
      moveLimit: 10,
      bossModifiers: [],
      rewardGold: 15,
      tiles: [
        { coord: { col: 2, row: 2 }, kind: 'golden' },
        { coord: { col: 4, row: 3 }, kind: 'trampoline' },
        { coord: { col: 1, row: 4 }, kind: 'electrified' },
      ],
      enemies: [
        { id: 'e_king_1', kind: 'king', team: 'enemy', pos: { col: 4, row: 5 } },
        {
          id: 'e_rook_1',
          kind: 'rook',
          team: 'enemy',
          pos: { col: 4, row: 4 },
          material: 'reinforced',
        },
        {
          id: 'e_pawn_1',
          kind: 'pawn',
          team: 'enemy',
          pos: { col: 2, row: 4 },
          material: 'golden',
        },
        { id: 'e_knight_1', kind: 'knight', team: 'enemy', pos: { col: 1, row: 3 } },
      ],
    },
    playerPieces: [
      createPiece({ id: 'p_king', kind: 'king', team: 'player', col: 1, row: 0 }),
      createPiece({ id: 'p_queen', kind: 'queen', team: 'player', col: 3, row: 1 }),
      createPiece({ id: 'p_rook', kind: 'rook', team: 'player', col: 4, row: 0 }),
      createPiece({ id: 'p_pawn_1', kind: 'pawn', team: 'player', col: 0, row: 4 }),
      createPiece({ id: 'p_pawn_2', kind: 'pawn', team: 'player', col: 2, row: 1 }),
    ],
  },
  {
    subtitle: 'Sala 2 · Activa casillas tácticas y experimenta con piezas mutantes.',
    encounter: {
      id: 'demo-act2-mutants',
      name: 'Altar de Cristal',
      act: 2,
      isBoss: false,
      config: { cols: 6, rows: 7 },
      objective: 'clear_board',
      moveLimit: 12,
      bossModifiers: [],
      rewardGold: 22,
      tiles: [
        { coord: { col: 3, row: 3 }, kind: 'altar' },
        { coord: { col: 1, row: 2 }, kind: 'golden' },
        { coord: { col: 4, row: 4 }, kind: 'burning' },
        { coord: { col: 2, row: 5 }, kind: 'electrified' },
      ],
      enemies: [
        { id: 'e_king_2', kind: 'king', team: 'enemy', pos: { col: 3, row: 6 } },
        { id: 'e_bishop_2', kind: 'bishop', team: 'enemy', pos: { col: 1, row: 5 } },
        {
          id: 'e_pawn_2a',
          kind: 'pawn',
          team: 'enemy',
          pos: { col: 2, row: 4 },
          material: 'volatile',
        },
        {
          id: 'e_pawn_2b',
          kind: 'pawn',
          team: 'enemy',
          pos: { col: 4, row: 5 },
          material: 'golden',
        },
      ],
    },
    playerPieces: [
      createPiece({ id: 'p_king', kind: 'king', team: 'player', col: 2, row: 0 }),
      createPiece({ id: 'p_cq', kind: 'crystal_queen', team: 'player', col: 3, row: 1 }),
      createPiece({ id: 'p_ek', kind: 'electric_knight', team: 'player', col: 1, row: 1 }),
      createPiece({ id: 'p_gp', kind: 'ghost_pawn', team: 'player', col: 4, row: 2 }),
      createPiece({
        id: 'p_fk',
        kind: 'false_king',
        team: 'player',
        col: 5,
        row: 1,
        material: 'reinforced',
      }),
    ],
  },
  {
    subtitle: 'Jefe · Los bordes opuestos se conectan con portales toroidales.',
    encounter: {
      id: 'demo-act3-toroid',
      name: 'Núcleo Toroidal',
      act: 3,
      isBoss: true,
      config: { cols: 6, rows: 6 },
      objective: 'eliminate_king',
      moveLimit: 11,
      bossModifiers: ['toroidal'],
      rewardGold: 35,
      tiles: [
        { coord: { col: 0, row: 2 }, kind: 'golden' },
        { coord: { col: 5, row: 2 }, kind: 'golden' },
        { coord: { col: 2, row: 3 }, kind: 'electrified' },
        { coord: { col: 3, row: 3 }, kind: 'altar' },
      ],
      enemies: [
        { id: 'e_king_3', kind: 'king', team: 'enemy', pos: { col: 5, row: 4 } },
        { id: 'e_rook_3', kind: 'rook', team: 'enemy', pos: { col: 0, row: 4 } },
        {
          id: 'e_knight_3',
          kind: 'knight',
          team: 'enemy',
          pos: { col: 3, row: 4 },
          material: 'reinforced',
        },
        {
          id: 'e_pawn_3',
          kind: 'pawn',
          team: 'enemy',
          pos: { col: 2, row: 5 },
          material: 'golden',
        },
      ],
    },
    playerPieces: [
      createPiece({ id: 'p_king', kind: 'king', team: 'player', col: 1, row: 0 }),
      createPiece({ id: 'p_rook', kind: 'rook', team: 'player', col: 0, row: 1 }),
      createPiece({ id: 'p_bishop', kind: 'bishop', team: 'player', col: 5, row: 1 }),
      createPiece({ id: 'p_knight', kind: 'knight', team: 'player', col: 3, row: 0 }),
      createPiece({ id: 'p_pawn', kind: 'pawn', team: 'player', col: 4, row: 3 }),
    ],
  },
  {
    subtitle: 'Arena 8×8 · Demostración de tablero dinámico N×M en alta densidad.',
    encounter: {
      id: 'demo-8x8-arena',
      name: 'Bastión 8×8',
      act: 3,
      isBoss: false,
      config: { cols: 8, rows: 8 },
      objective: 'eliminate_king',
      moveLimit: 16,
      bossModifiers: [],
      rewardGold: 30,
      tiles: [
        { coord: { col: 3, row: 3 }, kind: 'golden' },
        { coord: { col: 4, row: 4 }, kind: 'trampoline' },
        { coord: { col: 2, row: 5 }, kind: 'burning' },
        { coord: { col: 6, row: 2 }, kind: 'electrified' },
      ],
      enemies: [
        { id: 'e_king_8', kind: 'king', team: 'enemy', pos: { col: 4, row: 7 } },
        { id: 'e_queen_8', kind: 'queen', team: 'enemy', pos: { col: 3, row: 6 } },
        {
          id: 'e_rook_8',
          kind: 'rook',
          team: 'enemy',
          pos: { col: 0, row: 6 },
          material: 'reinforced',
        },
        { id: 'e_bishop_8', kind: 'bishop', team: 'enemy', pos: { col: 6, row: 6 } },
        {
          id: 'e_pawn_8a',
          kind: 'pawn',
          team: 'enemy',
          pos: { col: 4, row: 5 },
          material: 'golden',
        },
        { id: 'e_pawn_8b', kind: 'pawn', team: 'enemy', pos: { col: 5, row: 5 } },
      ],
    },
    playerPieces: [
      createPiece({ id: 'p_king', kind: 'king', team: 'player', col: 4, row: 0 }),
      createPiece({ id: 'p_queen', kind: 'queen', team: 'player', col: 3, row: 1 }),
      createPiece({ id: 'p_rook', kind: 'rook', team: 'player', col: 0, row: 0 }),
      createPiece({ id: 'p_bishop', kind: 'bishop', team: 'player', col: 5, row: 1 }),
      createPiece({ id: 'p_knight', kind: 'knight', team: 'player', col: 2, row: 0 }),
      createPiece({ id: 'p_pawn_a', kind: 'pawn', team: 'player', col: 1, row: 2 }),
      createPiece({ id: 'p_pawn_b', kind: 'pawn', team: 'player', col: 6, row: 5 }),
    ],
  },
];

export const DEMO_REWARDS: readonly RewardOption[] = [
  {
    kind: 'mutation',
    id: 'rw_billiard',
    mutationId: 'billiard',
    label: 'Rebote de Billar',
    description: 'Torres, alfiles y damas reflejan su vector contra los bordes del tablero.',
    cost: 0,
  },
  {
    kind: 'piece_upgrade',
    id: 'rw_reinforced',
    targetKind: 'rook',
    material: 'reinforced',
    label: 'Blindaje de Torre',
    description: 'Refuerza tu torre para resistir el primer impacto o explosión.',
    cost: 0,
  },
  {
    kind: 'gold',
    id: 'rw_gold',
    amount: 20,
    label: 'Cofre de Oro',
    description: 'Añade +20 de oro táctico a tu reserva para la siguiente sala.',
    cost: 0,
  },
];

export function buildDemoState(
  index: number,
  options?: {
    readonly carryGold?: number;
    readonly activeMutations?: readonly string[];
  },
): GameState {
  const bundle = DEMO_ENCOUNTERS[index] ?? DEMO_ENCOUNTERS[0];
  if (!bundle) {
    throw new Error('No demo encounters configured');
  }

  const enemyPieces = bundle.encounter.enemies.map((spec) =>
    createPiece({
      id: spec.id,
      kind: spec.kind,
      team: spec.team,
      col: spec.pos.col,
      row: spec.pos.row,
      material: spec.material,
    }),
  );

  const initial = createInitialState({
    config: bundle.encounter.config,
    pieces: [...bundle.playerPieces, ...enemyPieces],
    tiles: bundle.encounter.tiles,
    activeMutations: options?.activeMutations ?? [],
    activeBosses: bundle.encounter.bossModifiers,
    movesRemaining: bundle.encounter.moveLimit,
    gold: options?.carryGold ?? 10,
    roomObjective: bundle.encounter.objective,
    rngState: 0xcafe0001 + index * 97,
  });

  return {
    ...initial,
    enemyIntent: computeEnemyTurn(initial),
  };
}
