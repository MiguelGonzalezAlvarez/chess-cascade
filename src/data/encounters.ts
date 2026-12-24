import type { EncounterDef } from '../core/types';

/**
 * Curated 3-Act encounter pool (3 normal rooms + 1 Boss room per Act).
 *
 * INVARIANT: Enemy pieces and hazard tiles stay on rows >= 2 so rows 0..1
 * remain unobstructed for the player's starting army and recruited pieces.
 */
export const ENCOUNTERS: readonly EncounterDef[] = [
  // =========================================================================
  // ACT 1 — La Antesala de Pizarra (Boss: Gravedad Lateral)
  // =========================================================================
  {
    id: 'act1_opening_fork',
    name: 'Horquilla de Pizarra',
    act: 1,
    isBoss: false,
    config: { cols: 6, rows: 6 },
    objective: 'eliminate_king',
    moveLimit: 10,
    bossModifiers: [],
    tiles: [
      { coord: { col: 2, row: 3 }, kind: 'golden' },
      { coord: { col: 4, row: 4 }, kind: 'trampoline' },
    ],
    enemies: [
      { id: 'e_a1r1_king', kind: 'king', team: 'enemy', pos: { col: 4, row: 5 } },
      { id: 'e_a1r1_p1', kind: 'pawn', team: 'enemy', pos: { col: 2, row: 4 } },
      { id: 'e_a1r1_p2', kind: 'pawn', team: 'enemy', pos: { col: 4, row: 3 }, material: 'golden' },
      { id: 'e_a1r1_n1', kind: 'knight', team: 'enemy', pos: { col: 1, row: 4 } },
    ],
    rewardGold: 10,
  },
  {
    id: 'act1_pin_alley',
    name: 'Callejón de Clavada',
    act: 1,
    isBoss: false,
    config: { cols: 6, rows: 6 },
    objective: 'eliminate_king',
    moveLimit: 11,
    bossModifiers: [],
    tiles: [
      { coord: { col: 3, row: 3 }, kind: 'electrified' },
      { coord: { col: 0, row: 4 }, kind: 'golden' },
    ],
    enemies: [
      { id: 'e_a1r2_king', kind: 'king', team: 'enemy', pos: { col: 3, row: 5 } },
      { id: 'e_a1r2_rook', kind: 'rook', team: 'enemy', pos: { col: 3, row: 4 } },
      { id: 'e_a1r2_p1', kind: 'pawn', team: 'enemy', pos: { col: 0, row: 3 } },
      {
        id: 'e_a1r2_p2',
        kind: 'pawn',
        team: 'enemy',
        pos: { col: 5, row: 3 },
        material: 'volatile',
      },
    ],
    rewardGold: 12,
  },
  {
    id: 'act1_billiard_gallery',
    name: 'Galería de Rebote',
    act: 1,
    isBoss: false,
    config: { cols: 6, rows: 6 },
    objective: 'clear_board',
    moveLimit: 12,
    bossModifiers: [],
    tiles: [
      { coord: { col: 0, row: 3 }, kind: 'trampoline' },
      { coord: { col: 5, row: 3 }, kind: 'trampoline' },
      { coord: { col: 2, row: 5 }, kind: 'golden' },
    ],
    enemies: [
      { id: 'e_a1r3_b1', kind: 'bishop', team: 'enemy', pos: { col: 1, row: 5 } },
      { id: 'e_a1r3_p1', kind: 'pawn', team: 'enemy', pos: { col: 2, row: 4 }, material: 'golden' },
      { id: 'e_a1r3_p2', kind: 'pawn', team: 'enemy', pos: { col: 4, row: 4 } },
      {
        id: 'e_a1r3_p3',
        kind: 'pawn',
        team: 'enemy',
        pos: { col: 3, row: 3 },
        material: 'reinforced',
      },
    ],
    rewardGold: 14,
  },
  {
    id: 'act1_boss_gravity_left',
    name: 'Jefe: Péndulo de Izquierda',
    act: 1,
    isBoss: true,
    config: { cols: 6, rows: 6 },
    objective: 'eliminate_king',
    moveLimit: 14,
    bossModifiers: ['lateral_gravity_left'],
    tiles: [
      { coord: { col: 0, row: 4 }, kind: 'burning' },
      { coord: { col: 2, row: 3 }, kind: 'altar' },
      { coord: { col: 5, row: 5 }, kind: 'golden' },
    ],
    enemies: [
      { id: 'e_a1b_king', kind: 'king', team: 'enemy', pos: { col: 4, row: 5 } },
      {
        id: 'e_a1b_rook',
        kind: 'rook',
        team: 'enemy',
        pos: { col: 5, row: 4 },
        material: 'reinforced',
      },
      { id: 'e_a1b_b1', kind: 'bishop', team: 'enemy', pos: { col: 2, row: 5 } },
      { id: 'e_a1b_p1', kind: 'pawn', team: 'enemy', pos: { col: 3, row: 3 } },
      {
        id: 'e_a1b_p2',
        kind: 'pawn',
        team: 'enemy',
        pos: { col: 4, row: 3 },
        material: 'volatile',
      },
    ],
    rewardGold: 22,
  },

  // =========================================================================
  // ACT 2 — La Cámara de Ecos (Boss: Tablero Toroidal)
  // =========================================================================
  {
    id: 'act2_altar_crossroads',
    name: 'Cruce del Altar',
    act: 2,
    isBoss: false,
    config: { cols: 6, rows: 6 },
    objective: 'eliminate_king',
    moveLimit: 12,
    bossModifiers: [],
    tiles: [
      { coord: { col: 2, row: 3 }, kind: 'altar' },
      { coord: { col: 3, row: 3 }, kind: 'altar' },
      { coord: { col: 5, row: 4 }, kind: 'electrified' },
    ],
    enemies: [
      { id: 'e_a2r1_king', kind: 'king', team: 'enemy', pos: { col: 2, row: 5 } },
      { id: 'e_a2r1_q1', kind: 'rook', team: 'enemy', pos: { col: 4, row: 5 } },
      {
        id: 'e_a2r1_n1',
        kind: 'knight',
        team: 'enemy',
        pos: { col: 1, row: 4 },
        material: 'volatile',
      },
      {
        id: 'e_a2r1_p1',
        kind: 'pawn',
        team: 'enemy',
        pos: { col: 2, row: 4 },
        material: 'reinforced',
      },
      { id: 'e_a2r1_p2', kind: 'pawn', team: 'enemy', pos: { col: 4, row: 3 }, material: 'golden' },
    ],
    rewardGold: 16,
  },
  {
    id: 'act2_ember_bastion',
    name: 'Bastión de Brasas',
    act: 2,
    isBoss: false,
    config: { cols: 6, rows: 6 },
    objective: 'clear_board',
    moveLimit: 13,
    bossModifiers: [],
    tiles: [
      { coord: { col: 1, row: 3 }, kind: 'burning' },
      { coord: { col: 4, row: 3 }, kind: 'burning' },
      { coord: { col: 2, row: 4 }, kind: 'trampoline' },
      { coord: { col: 3, row: 4 }, kind: 'golden' },
    ],
    enemies: [
      {
        id: 'e_a2r2_r1',
        kind: 'rook',
        team: 'enemy',
        pos: { col: 0, row: 5 },
        material: 'reinforced',
      },
      { id: 'e_a2r2_b1', kind: 'bishop', team: 'enemy', pos: { col: 5, row: 5 } },
      {
        id: 'e_a2r2_n1',
        kind: 'knight',
        team: 'enemy',
        pos: { col: 3, row: 5 },
        material: 'volatile',
      },
      { id: 'e_a2r2_p1', kind: 'pawn', team: 'enemy', pos: { col: 1, row: 4 } },
      { id: 'e_a2r2_p2', kind: 'pawn', team: 'enemy', pos: { col: 4, row: 4 }, material: 'golden' },
    ],
    rewardGold: 18,
  },
  {
    id: 'act2_long_corridor',
    name: 'Corredor de Promoción',
    act: 2,
    isBoss: false,
    config: { cols: 6, rows: 7 },
    objective: 'eliminate_king',
    moveLimit: 14,
    bossModifiers: [],
    tiles: [
      { coord: { col: 1, row: 4 }, kind: 'trampoline' },
      { coord: { col: 4, row: 4 }, kind: 'electrified' },
      { coord: { col: 2, row: 5 }, kind: 'golden' },
      { coord: { col: 3, row: 2 }, kind: 'golden' },
    ],
    enemies: [
      { id: 'e_a2r3_king', kind: 'king', team: 'enemy', pos: { col: 3, row: 6 } },
      { id: 'e_a2r3_r1', kind: 'rook', team: 'enemy', pos: { col: 0, row: 6 } },
      { id: 'e_a2r3_b1', kind: 'bishop', team: 'enemy', pos: { col: 5, row: 5 } },
      {
        id: 'e_a2r3_p1',
        kind: 'pawn',
        team: 'enemy',
        pos: { col: 2, row: 4 },
        material: 'reinforced',
      },
      {
        id: 'e_a2r3_p2',
        kind: 'pawn',
        team: 'enemy',
        pos: { col: 3, row: 4 },
        material: 'volatile',
      },
      { id: 'e_a2r3_p3', kind: 'pawn', team: 'enemy', pos: { col: 4, row: 5 } },
    ],
    rewardGold: 20,
  },
  {
    id: 'act2_boss_toroidal',
    name: 'Jefe: Anillo Toroidal',
    act: 2,
    isBoss: true,
    config: { cols: 6, rows: 6 },
    objective: 'eliminate_king',
    moveLimit: 15,
    bossModifiers: ['toroidal'],
    tiles: [
      { coord: { col: 0, row: 4 }, kind: 'electrified' },
      { coord: { col: 5, row: 4 }, kind: 'electrified' },
      { coord: { col: 2, row: 3 }, kind: 'trampoline' },
      { coord: { col: 3, row: 5 }, kind: 'golden' },
    ],
    enemies: [
      { id: 'e_a2b_king', kind: 'king', team: 'enemy', pos: { col: 5, row: 5 } },
      {
        id: 'e_a2b_r1',
        kind: 'rook',
        team: 'enemy',
        pos: { col: 0, row: 5 },
        material: 'reinforced',
      },
      { id: 'e_a2b_b1', kind: 'bishop', team: 'enemy', pos: { col: 3, row: 4 } },
      {
        id: 'e_a2b_n1',
        kind: 'knight',
        team: 'enemy',
        pos: { col: 2, row: 5 },
        material: 'volatile',
      },
      { id: 'e_a2b_p1', kind: 'pawn', team: 'enemy', pos: { col: 1, row: 3 } },
      { id: 'e_a2b_p2', kind: 'pawn', team: 'enemy', pos: { col: 4, row: 3 }, material: 'golden' },
    ],
    rewardGold: 28,
  },

  // =========================================================================
  // ACT 3 — El Santuario del Espejo (Boss: Espejo)
  // =========================================================================
  {
    id: 'act3_volt_matrix',
    name: 'Matriz Voltáica',
    act: 3,
    isBoss: false,
    config: { cols: 6, rows: 6 },
    objective: 'eliminate_king',
    moveLimit: 13,
    bossModifiers: [],
    tiles: [
      { coord: { col: 1, row: 3 }, kind: 'electrified' },
      { coord: { col: 4, row: 3 }, kind: 'electrified' },
      { coord: { col: 2, row: 4 }, kind: 'altar' },
      { coord: { col: 3, row: 4 }, kind: 'golden' },
    ],
    enemies: [
      { id: 'e_a3r1_king', kind: 'king', team: 'enemy', pos: { col: 3, row: 5 } },
      { id: 'e_a3r1_q1', kind: 'queen', team: 'enemy', pos: { col: 1, row: 5 } },
      {
        id: 'e_a3r1_r1',
        kind: 'rook',
        team: 'enemy',
        pos: { col: 5, row: 5 },
        material: 'reinforced',
      },
      {
        id: 'e_a3r1_p1',
        kind: 'pawn',
        team: 'enemy',
        pos: { col: 2, row: 3 },
        material: 'volatile',
      },
      { id: 'e_a3r1_p2', kind: 'pawn', team: 'enemy', pos: { col: 4, row: 4 } },
    ],
    rewardGold: 22,
  },
  {
    id: 'act3_volatile_citadel',
    name: 'Ciudadela Volátil',
    act: 3,
    isBoss: false,
    config: { cols: 6, rows: 6 },
    objective: 'clear_board',
    moveLimit: 14,
    bossModifiers: [],
    tiles: [
      { coord: { col: 0, row: 4 }, kind: 'burning' },
      { coord: { col: 5, row: 4 }, kind: 'burning' },
      { coord: { col: 2, row: 3 }, kind: 'trampoline' },
      { coord: { col: 3, row: 3 }, kind: 'trampoline' },
    ],
    enemies: [
      {
        id: 'e_a3r2_r1',
        kind: 'rook',
        team: 'enemy',
        pos: { col: 1, row: 5 },
        material: 'reinforced',
      },
      {
        id: 'e_a3r2_r2',
        kind: 'rook',
        team: 'enemy',
        pos: { col: 4, row: 5 },
        material: 'volatile',
      },
      { id: 'e_a3r2_b1', kind: 'bishop', team: 'enemy', pos: { col: 2, row: 5 } },
      {
        id: 'e_a3r2_n1',
        kind: 'knight',
        team: 'enemy',
        pos: { col: 3, row: 4 },
        material: 'volatile',
      },
      { id: 'e_a3r2_p1', kind: 'pawn', team: 'enemy', pos: { col: 0, row: 3 }, material: 'golden' },
      { id: 'e_a3r2_p2', kind: 'pawn', team: 'enemy', pos: { col: 5, row: 3 }, material: 'golden' },
    ],
    rewardGold: 24,
  },
  {
    id: 'act3_sacred_prism',
    name: 'Prisma de Sacrificio',
    act: 3,
    isBoss: false,
    config: { cols: 6, rows: 6 },
    objective: 'eliminate_king',
    moveLimit: 14,
    bossModifiers: [],
    tiles: [
      { coord: { col: 2, row: 4 }, kind: 'altar' },
      { coord: { col: 3, row: 4 }, kind: 'altar' },
      { coord: { col: 1, row: 5 }, kind: 'burning' },
      { coord: { col: 4, row: 5 }, kind: 'golden' },
    ],
    enemies: [
      {
        id: 'e_a3r3_king',
        kind: 'king',
        team: 'enemy',
        pos: { col: 2, row: 5 },
        material: 'reinforced',
      },
      { id: 'e_a3r3_q1', kind: 'queen', team: 'enemy', pos: { col: 4, row: 4 } },
      { id: 'e_a3r3_b1', kind: 'bishop', team: 'enemy', pos: { col: 0, row: 5 } },
      {
        id: 'e_a3r3_n1',
        kind: 'knight',
        team: 'enemy',
        pos: { col: 5, row: 4 },
        material: 'volatile',
      },
      { id: 'e_a3r3_p1', kind: 'pawn', team: 'enemy', pos: { col: 1, row: 3 } },
      {
        id: 'e_a3r3_p2',
        kind: 'pawn',
        team: 'enemy',
        pos: { col: 3, row: 3 },
        material: 'reinforced',
      },
    ],
    rewardGold: 26,
  },
  {
    id: 'act3_boss_mirror_hall',
    name: 'Jefe Final: Sala del Espejo',
    act: 3,
    isBoss: true,
    config: { cols: 6, rows: 7 },
    objective: 'eliminate_king',
    moveLimit: 18,
    bossModifiers: ['mirror'],
    tiles: [
      { coord: { col: 2, row: 4 }, kind: 'altar' },
      { coord: { col: 3, row: 4 }, kind: 'altar' },
      { coord: { col: 0, row: 5 }, kind: 'electrified' },
      { coord: { col: 5, row: 5 }, kind: 'electrified' },
      { coord: { col: 2, row: 2 }, kind: 'golden' },
      { coord: { col: 3, row: 2 }, kind: 'golden' },
    ],
    enemies: [
      {
        id: 'e_a3b_king',
        kind: 'king',
        team: 'enemy',
        pos: { col: 2, row: 6 },
        material: 'reinforced',
      },
      { id: 'e_a3b_q1', kind: 'queen', team: 'enemy', pos: { col: 3, row: 6 } },
      { id: 'e_a3b_r1', kind: 'rook', team: 'enemy', pos: { col: 0, row: 6 } },
      { id: 'e_a3b_r2', kind: 'rook', team: 'enemy', pos: { col: 5, row: 6 } },
      {
        id: 'e_a3b_n1',
        kind: 'knight',
        team: 'enemy',
        pos: { col: 1, row: 4 },
        material: 'volatile',
      },
      {
        id: 'e_a3b_n2',
        kind: 'knight',
        team: 'enemy',
        pos: { col: 4, row: 4 },
        material: 'volatile',
      },
      { id: 'e_a3b_p1', kind: 'pawn', team: 'enemy', pos: { col: 2, row: 5 }, material: 'golden' },
      { id: 'e_a3b_p2', kind: 'pawn', team: 'enemy', pos: { col: 3, row: 5 }, material: 'golden' },
    ],
    rewardGold: 40,
  },
];

export function getEncounterById(id: string): EncounterDef | undefined {
  return ENCOUNTERS.find((enc) => enc.id === id);
}

export function getEncountersForAct(act: number, isBoss?: boolean): readonly EncounterDef[] {
  return ENCOUNTERS.filter((enc) => {
    if (enc.act !== act) return false;
    if (isBoss !== undefined && enc.isBoss !== isBoss) return false;
    return true;
  });
}

export function getBossEncountersForAct(act: number): readonly EncounterDef[] {
  return getEncountersForAct(act, true);
}
