# Chess Cascade (Project Gambit)

Tactical chess chain-reaction roguelike built on a **deterministic headless TypeScript simulation engine** and developed through an **AI Software Factory** workflow.

**Live Playable Build**: https://miguelgonzalezalvarez.github.io/chess-cascade/

## Core Pillars

- **Pure Chess Geometry**: Chains come from ray bounces (`Billar`), X-ray pierces (`Rayos X`), pin detonations (`Clavada Explosiva`), piston pushes (`Pistón`), posthumous inheritance (`Venganza Póstuma`), mutant promotions (`Dama de Cristal`, `Caballo Eléctrico`, `Falso Rey`), tile modifiers, and boss board physics — **no poker hands and no `chips × mult` scoring**.
- **Total Readability**: Pure `simulateMove` previews every step, bounce, X-ray pierce, portal wrap, capture, secondary pin-bomb kill, pin line, and enemy intent before you commit a move.
- **Headless Core**: `src/core/` and `src/data/` have zero React, DOM, Web Audio, or `Math.random()` dependencies, driven by a deterministic Mulberry32 PRNG and an ordered `GameEvent[]` queue.
- **Dark Geometric Tactile Aesthetic**: High-contrast slate/neon geometry, crisp SVG pieces, live trajectory arrows, Canvas 2D particles, hitstop/shake, and procedural Web Audio with ascending pitch per chain event.

## Game Modes

- **Nueva Run (3 Actos)**: Seeded deterministic roguelike campaign across 3 Acts (normal rooms + Boss room per Act with `Gravedad Lateral`, `Tablero Toroidal`, or `Arena Espejo`), between-room reward drafts, and mutant pawn promotions.
- **Laboratorio (Showcase)**: Jump directly into curated 6×6 and 6×7 synergy arenas pre-equipped with `Billar + Rayos X + Clavada Explosiva`.

## Stack

- **TypeScript** (strict, `noUncheckedIndexedAccess`)
- **Vite 8** + **React 19**
- **SVG / Canvas 2D** + **Web Audio API** (zero external audio files)
- **Vitest 5** (14 test suites, 85 passing tests)
- **Biome 2** (lint & format check)
- **GitHub Actions** (CI + GitHub Pages deployment)

## Architecture

```text
src/core/   Pure simulation engine, mutations, tiles, bosses, promotions, run loop (zero DOM/React)
src/data/   Static catalogs for pieces, mutants, mutations, encounters, bosses, tiles (zero DOM/React)
src/audio/  Procedural Web Audio synth with ascending pentatonic chain pitch
src/ui/     React presentation, SVG board, live preview overlay, Event Queue player, Canvas 2D FxLayer
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/GDD.md](docs/GDD.md), [AGENTS.md](AGENTS.md), and [FACTORY.md](FACTORY.md).

## Local Development

```bash
npm install
npm run dev          # Start Vite dev server
npm run typecheck    # Strict TypeScript check
npm run lint         # Biome lint & format check
npm run test:run     # Run Vitest suite once (14 files / 85 tests)
npm run build        # Typecheck + production build to dist/
```

## Milestone Roadmap

| Milestone | Scope | Status |
| --- | --- | --- |
| **M1** | Motor Core y Tablero Parametrizable | Shipped (PR #39) |
| **M2** | UI Básica + Sistema de Preview | Shipped (PR #43) |
| **M3** | Primeras Sinergias Geométricas | Shipped (PR #42) |
| **M4** | Bucle de Run, Salas y Coronación Mutante | Shipped (PR #40) |
| **M5** | Jefes de Acto y Modificadores de Casilla | Shipped (PR #42) |
| **M6** | Juice y Pulido Sensorial | Shipped (PR #41) |
| **MVP** | Full M1–M6 Integration, E2E QA & Docs | Shipped |
