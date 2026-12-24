import type { MutantPieceKind, PieceCatalogEntry, PieceKind, PieceMaterial } from '../core/types';

export interface MaterialCatalogEntry {
  readonly material: PieceMaterial;
  readonly name: string;
  readonly description: string;
  readonly colorToken: string;
  readonly bonusHp: number;
  readonly bonusGold: number;
}

export const MUTANT_PIECE_KINDS: readonly MutantPieceKind[] = [
  'crystal_queen',
  'electric_knight',
  'false_king',
  'ghost_pawn',
];

export const PROMOTABLE_MUTANT_KINDS: readonly MutantPieceKind[] = [
  'crystal_queen',
  'electric_knight',
  'false_king',
];

export const PIECE_CATALOG: Readonly<Record<PieceKind, PieceCatalogEntry>> = {
  king: {
    kind: 'king',
    name: 'Rey',
    description:
      'Pieza real. Se mueve 1 casilla en cualquier dirección. Si cae tu Rey, termina la run.',
    isMutant: false,
    baseHp: 1,
    baseValue: 100,
    symbol: 'K',
  },
  queen: {
    kind: 'queen',
    name: 'Dama',
    description: 'Proyección ortogonal y diagonal sin límite de alcance.',
    isMutant: false,
    baseHp: 1,
    baseValue: 9,
    symbol: 'Q',
  },
  rook: {
    kind: 'rook',
    name: 'Torre',
    description: 'Deslizamiento ortogonal ideal para rebotes en billar, rayos X y clavadas.',
    isMutant: false,
    baseHp: 1,
    baseValue: 5,
    symbol: 'R',
  },
  bishop: {
    kind: 'bishop',
    name: 'Alfil',
    description: 'Deslizamiento diagonal de gran ángulo para carambolas y vectores cruzados.',
    isMutant: false,
    baseHp: 1,
    baseValue: 3,
    symbol: 'B',
  },
  knight: {
    kind: 'knight',
    name: 'Caballo',
    description: 'Salto en L que ignora obstáculos y descoloca formaciones enemigas.',
    isMutant: false,
    baseHp: 1,
    baseValue: 3,
    symbol: 'N',
  },
  pawn: {
    kind: 'pawn',
    name: 'Peón',
    description: 'Avanza hacia la última fila para coronar en una pieza mutante.',
    isMutant: false,
    baseHp: 1,
    baseValue: 1,
    symbol: 'P',
  },
  crystal_queen: {
    kind: 'crystal_queen',
    name: 'Dama de Cristal',
    description:
      'Pieza mutante. Se mueve como Dama + Caballo, pero se fragmenta y estalla tras 2 capturas.',
    isMutant: true,
    baseHp: 1,
    baseValue: 10,
    symbol: 'CQ',
  },
  electric_knight: {
    kind: 'electric_knight',
    name: 'Caballo Eléctrico',
    description:
      'Pieza mutante. Al aterrizar tras su salto en L electrifica las casillas ortogonales adyacentes.',
    isMutant: true,
    baseHp: 1,
    baseValue: 4,
    symbol: 'EN',
  },
  false_king: {
    kind: 'false_king',
    name: 'Falso Rey',
    description:
      'Pieza mutante. Provoca y atrae enemigos adyacentes hacia él; perderlo no provoca derrota.',
    isMutant: true,
    baseHp: 1,
    baseValue: 5,
    symbol: 'FK',
  },
  ghost_pawn: {
    kind: 'ghost_pawn',
    name: 'Peón Fantasma',
    description: 'Eco espectral invocado por la Sala del Espejo. Avanza y amenaza en silencio.',
    isMutant: true,
    baseHp: 1,
    baseValue: 2,
    symbol: 'GP',
  },
};

export const PIECE_CATALOG_LIST: readonly PieceCatalogEntry[] = Object.values(PIECE_CATALOG);

export const MATERIAL_CATALOG: Readonly<Record<PieceMaterial, MaterialCatalogEntry>> = {
  normal: {
    material: 'normal',
    name: 'Pizarra',
    description: 'Material estándar sin propiedades físicas adicionales.',
    colorToken: '#cbd5e1',
    bonusHp: 0,
    bonusGold: 0,
  },
  golden: {
    material: 'golden',
    name: 'Dorado',
    description: 'Genera oro adicional al capturar enemigos o ser destruida.',
    colorToken: '#fbbf24',
    bonusHp: 0,
    bonusGold: 5,
  },
  reinforced: {
    material: 'reinforced',
    name: 'Reforzado',
    description: 'Resiste un impacto adicional antes de romperse (+1 HP).',
    colorToken: '#38bdf8',
    bonusHp: 1,
    bonusGold: 0,
  },
  volatile: {
    material: 'volatile',
    name: 'Volátil',
    description: 'Al ser destruida detona una explosión geométrica sobre las casillas vecinas.',
    colorToken: '#fb7185',
    bonusHp: 0,
    bonusGold: 0,
  },
};

export const MATERIAL_CATALOG_LIST: readonly MaterialCatalogEntry[] =
  Object.values(MATERIAL_CATALOG);

export function getPieceCatalogEntry(kind: PieceKind): PieceCatalogEntry {
  return PIECE_CATALOG[kind];
}

export function getMaterialCatalogEntry(material: PieceMaterial): MaterialCatalogEntry {
  return MATERIAL_CATALOG[material];
}
