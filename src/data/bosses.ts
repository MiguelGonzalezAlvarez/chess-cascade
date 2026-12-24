import type { BossCatalogEntry, BossModifierId } from '../core/types';

export const BOSS_CATALOG: Readonly<Record<BossModifierId, BossCatalogEntry>> = {
  lateral_gravity_left: {
    id: 'lateral_gravity_left',
    name: 'Gravedad Lateral (Izquierda)',
    description:
      'Al cierre de cada turno, todas las piezas deslizan 1 casilla hacia la izquierda si el espacio está libre.',
    act: 1,
  },
  lateral_gravity_right: {
    id: 'lateral_gravity_right',
    name: 'Gravedad Lateral (Derecha)',
    description:
      'Al cierre de cada turno, todas las piezas deslizan 1 casilla hacia la derecha si el espacio está libre.',
    act: 1,
  },
  toroidal: {
    id: 'toroidal',
    name: 'Tablero Toroidal',
    description:
      'Los bordes opuestos se conectan entre sí. Los deslizamientos y rayos atraviesan el borde y reaparecen al otro lado.',
    act: 2,
  },
  mirror: {
    id: 'mirror',
    name: 'Sala del Espejo',
    description:
      'Cada vez que capturas una pieza enemiga, brota un Peón Fantasma en la casilla simétrica disponible.',
    act: 3,
  },
};

export const BOSS_CATALOG_LIST: readonly BossCatalogEntry[] = Object.values(BOSS_CATALOG);

export function getBossCatalogEntry(id: BossModifierId): BossCatalogEntry {
  return BOSS_CATALOG[id];
}
