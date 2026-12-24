import type { TileCatalogEntry, TileKind } from '../core/types';

export const TILE_CATALOG: Readonly<Record<TileKind, TileCatalogEntry>> = {
  normal: {
    kind: 'normal',
    name: 'Pizarra',
    description: 'Casilla estándar sin modificador físico.',
    colorToken: '#1e293b',
  },
  trampoline: {
    kind: 'trampoline',
    name: 'Trampolín',
    description: 'Impulsa o redirige una casilla extra a la pieza que aterriza sobre ella.',
    colorToken: '#22d3ee',
  },
  altar: {
    kind: 'altar',
    name: 'Altar de Sacrificio',
    description: 'Surge al sacrificar una pieza aliada; daña o destruye a los enemigos que entran.',
    colorToken: '#a855f7',
  },
  electrified: {
    kind: 'electrified',
    name: 'Electrificada',
    description: 'Descarga energía geométrica que daña o paraliza a las piezas enemigas.',
    colorToken: '#38bdf8',
  },
  burning: {
    kind: 'burning',
    name: 'En Llamas',
    description: 'Consume a las piezas no reforzadas que entran o terminan el turno sobre ella.',
    colorToken: '#f97316',
  },
  golden: {
    kind: 'golden',
    name: 'Dorada',
    description: 'Otorga oro adicional al pisarla o completar una captura en esta casilla.',
    colorToken: '#fbbf24',
  },
};

export const TILE_CATALOG_LIST: readonly TileCatalogEntry[] = Object.values(TILE_CATALOG);

export function getTileCatalogEntry(kind: TileKind): TileCatalogEntry {
  return TILE_CATALOG[kind];
}
