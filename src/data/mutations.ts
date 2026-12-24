import type { MutationCatalogEntry } from '../core/types';

export interface ExtendedMutationCatalogEntry extends MutationCatalogEntry {
  readonly iconHint: string;
  readonly maxStacks: number;
}

export const MUTATION_CATALOG: Readonly<Record<string, ExtendedMutationCatalogEntry>> = {
  billiard: {
    id: 'billiard',
    name: 'Billar',
    description:
      'Las piezas deslizantes (Torre, Alfil, Dama) rebotan en los bordes del tablero para encadenar ángulos imposibles.',
    rarity: 'common',
    cost: 12,
    tags: ['geometria', 'rebote', 'deslizante'],
    iconHint: 'corner-down-right',
    maxStacks: 2,
  },
  xray: {
    id: 'xray',
    name: 'Rayos X',
    description:
      'Ataque de eco: los rayos deslizantes perforan la primera pieza enemiga y continúan golpeando detrás.',
    rarity: 'rare',
    cost: 18,
    tags: ['geometria', 'perforacion', 'deslizante'],
    iconHint: 'scan-line',
    maxStacks: 2,
  },
  pin_bomb: {
    id: 'pin_bomb',
    name: 'Clavada Explosiva',
    description:
      'Cuando una pieza enemiga queda clavada contra otro objetivo, se carga y detona al final de la resolución.',
    rarity: 'rare',
    cost: 16,
    tags: ['clavada', 'explosion', 'cadena'],
    iconHint: 'bomb',
    maxStacks: 1,
  },
  piston: {
    id: 'piston',
    name: 'Pistón',
    description:
      'Contagio de movimiento: cuando un peón captura en diagonal, las piezas aliadas de su columna avanzan 1 casilla.',
    rarity: 'common',
    cost: 10,
    tags: ['peon', 'empuje', 'cadena'],
    iconHint: 'arrow-up-from-line',
    maxStacks: 1,
  },
  vengeance: {
    id: 'vengeance',
    name: 'Venganza Póstuma',
    description:
      'Si una Torre aliada cae, tus Alfiles heredan sus vectores ortogonales durante el resto de la sala.',
    rarity: 'boss',
    cost: 20,
    tags: ['sacrificio', 'vectores', 'sinergia'],
    iconHint: 'flame',
    maxStacks: 1,
  },
};

export const MUTATION_CATALOG_LIST: readonly ExtendedMutationCatalogEntry[] =
  Object.values(MUTATION_CATALOG);

export function getMutationCatalogEntry(id: string): ExtendedMutationCatalogEntry | undefined {
  return MUTATION_CATALOG[id];
}
