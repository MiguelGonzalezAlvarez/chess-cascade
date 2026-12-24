import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BOSS_CATALOG,
  BOSS_CATALOG_LIST,
  ENCOUNTERS,
  getBossCatalogEntry,
  getBossEncountersForAct,
  getEncounterById,
  getEncountersForAct,
  getMaterialCatalogEntry,
  getMutationCatalogEntry,
  getPieceCatalogEntry,
  getTileCatalogEntry,
  MATERIAL_CATALOG,
  MUTANT_PIECE_KINDS,
  MUTATION_CATALOG,
  MUTATION_CATALOG_LIST,
  PIECE_CATALOG,
  PROMOTABLE_MUTANT_KINDS,
  TILE_CATALOG,
} from '../../data';
import { coordKey, isInBounds } from '../coords';
import { createGameStateFromEncounter, DEFAULT_PLAYER_ARMY } from '../run';

describe('data architecture invariants', () => {
  it('ensures src/data/, src/core/run.ts, and src/core/promotion.ts have zero React, DOM, or Math.random usage', () => {
    const dataDir = fileURLToPath(new URL('../../data', import.meta.url));
    const coreDir = fileURLToPath(new URL('..', import.meta.url));

    const dataFiles = readdirSync(dataDir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => join(dataDir, f));
    const targetFiles = [...dataFiles, join(coreDir, 'run.ts'), join(coreDir, 'promotion.ts')];

    expect(dataFiles.length).toBeGreaterThanOrEqual(6);

    const forbiddenPatterns = [
      /from\s+['"]react['"]/,
      /from\s+['"]react-dom['"]/,
      /from\s+['"]lucide-react['"]/,
      /\bwindow\b/,
      /\bdocument\b/,
      /\bHTMLElement\b/,
      /\bAudioContext\b/,
      /\blocalStorage\b/,
      /\brequestAnimationFrame\b/,
      /\bMath\.random\s*\(/,
    ];

    for (const filePath of targetFiles) {
      const content = readFileSync(filePath, 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(pattern.test(content), `${filePath} matched forbidden pattern ${pattern}`).toBe(
          false,
        );
      }
    }
  });
});

describe('catalog integrity', () => {
  it('covers all base and mutant pieces and piece materials', () => {
    const expectedPieces = [
      'king',
      'queen',
      'rook',
      'bishop',
      'knight',
      'pawn',
      'crystal_queen',
      'electric_knight',
      'false_king',
      'ghost_pawn',
    ] as const;

    for (const kind of expectedPieces) {
      const entry = getPieceCatalogEntry(kind);
      expect(entry).toBeDefined();
      expect(entry.kind).toBe(kind);
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.description.length).toBeGreaterThan(0);
      expect(PIECE_CATALOG[kind]).toEqual(entry);
    }

    expect(MUTANT_PIECE_KINDS).toEqual([
      'crystal_queen',
      'electric_knight',
      'false_king',
      'ghost_pawn',
    ]);
    expect(PROMOTABLE_MUTANT_KINDS).toEqual(['crystal_queen', 'electric_knight', 'false_king']);

    for (const mat of ['normal', 'golden', 'reinforced', 'volatile'] as const) {
      expect(MATERIAL_CATALOG[mat]).toEqual(getMaterialCatalogEntry(mat));
      expect(MATERIAL_CATALOG[mat].name.length).toBeGreaterThan(0);
    }
  });

  it('covers all M3 geometric mutations, M5 tiles, and M5 bosses', () => {
    const expectedMutations = ['billiard', 'xray', 'pin_bomb', 'piston', 'vengeance'];
    expect(MUTATION_CATALOG_LIST.map((m) => m.id).sort()).toEqual([...expectedMutations].sort());
    for (const id of expectedMutations) {
      const entry = getMutationCatalogEntry(id);
      expect(entry).toBeDefined();
      expect(entry?.maxStacks).toBeGreaterThanOrEqual(1);
      expect(entry?.tags.length).toBeGreaterThan(0);
      expect(entry?.iconHint.length).toBeGreaterThan(0);
      expect(MUTATION_CATALOG[id]).toEqual(entry);
    }

    for (const kind of [
      'normal',
      'trampoline',
      'altar',
      'electrified',
      'burning',
      'golden',
    ] as const) {
      expect(TILE_CATALOG[kind]).toEqual(getTileCatalogEntry(kind));
      expect(TILE_CATALOG[kind].colorToken.startsWith('#')).toBe(true);
    }

    expect(BOSS_CATALOG_LIST).toHaveLength(4);
    for (const bossId of [
      'lateral_gravity_left',
      'lateral_gravity_right',
      'toroidal',
      'mirror',
    ] as const) {
      expect(BOSS_CATALOG[bossId]).toEqual(getBossCatalogEntry(bossId));
      expect(BOSS_CATALOG[bossId].act).toBeGreaterThanOrEqual(1);
      expect(BOSS_CATALOG[bossId].act).toBeLessThanOrEqual(3);
    }
  });
});

describe('encounter catalog validation', () => {
  it('provides 3 normal rooms + 1 boss room per Act across Acts 1–3 with at least one 6x7 room', () => {
    for (const act of [1, 2, 3]) {
      expect(getEncountersForAct(act, false)).toHaveLength(3);
      expect(getBossEncountersForAct(act)).toHaveLength(1);
      const boss = getBossEncountersForAct(act)[0];
      expect(boss?.bossModifiers.length).toBeGreaterThanOrEqual(1);
    }

    expect(ENCOUNTERS.some((e) => e.config.cols === 6 && e.config.rows === 7)).toBe(true);
  });

  it('has unique IDs, valid in-bounds coordinates, zero overlaps, required kings, and solvable move limits', () => {
    const encounterIds = new Set<string>();
    const allPieceIds = new Set<string>();

    for (const enc of ENCOUNTERS) {
      expect(encounterIds.has(enc.id)).toBe(false);
      encounterIds.add(enc.id);
      expect(getEncounterById(enc.id)).toEqual(enc);
      expect(enc.moveLimit).toBeGreaterThanOrEqual(6);
      expect(enc.rewardGold).toBeGreaterThan(0);

      const tileCoords = new Set<string>();
      for (const tile of enc.tiles) {
        expect(isInBounds(tile.coord, enc.config), `${enc.id} tile out of bounds`).toBe(true);
        expect(
          tile.coord.row,
          `${enc.id} tile should leave rows 0..1 clear`,
        ).toBeGreaterThanOrEqual(2);
        const key = coordKey(tile.coord);
        expect(tileCoords.has(key), `${enc.id} duplicate tile at ${key}`).toBe(false);
        tileCoords.add(key);
      }

      const occupied = new Set<string>();
      for (const enemy of enc.enemies) {
        expect(isInBounds(enemy.pos, enc.config), `${enc.id} enemy ${enemy.id} out of bounds`).toBe(
          true,
        );
        expect(
          enemy.pos.row,
          `${enc.id} enemy ${enemy.id} should leave rows 0..1 clear`,
        ).toBeGreaterThanOrEqual(2);
        const key = coordKey(enemy.pos);
        expect(occupied.has(key), `${enc.id} overlapping enemy at ${key}`).toBe(false);
        occupied.add(key);
        expect(allPieceIds.has(enemy.id), `duplicate enemy piece id ${enemy.id}`).toBe(false);
        allPieceIds.add(enemy.id);
      }

      if (enc.objective === 'eliminate_king') {
        const kings = enc.enemies.filter((e) => e.kind === 'king');
        expect(kings, `${enc.id} must include an enemy king`).toHaveLength(1);
      } else {
        expect(enc.enemies.length).toBeGreaterThan(0);
      }

      // Verify every encounter constructs a completely valid playable GameState with DEFAULT_PLAYER_ARMY.
      const state = createGameStateFromEncounter(enc, DEFAULT_PLAYER_ARMY, [], 12345);
      expect(state.pieces.length).toBe(enc.enemies.length + DEFAULT_PLAYER_ARMY.length);
      expect(state.movesRemaining).toBe(enc.moveLimit);
      expect(state.activeBosses).toEqual(enc.bossModifiers);
    }
  });
});
