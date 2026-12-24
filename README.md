# Chess Cascade (Project Gambit)

Tactical chess chain-reaction roguelike built on a **deterministic headless TypeScript simulation engine** and developed through an **AI Software Factory** workflow.

**Live Preview**: https://miguelgonzalezalvarez.github.io/chess-cascade/

## Core Pillars

- **Pure Chess Geometry**: Chains come from ray bounces, X-ray pierces, pin detonations, piston pushes, mutant promotions, tile modifiers, and boss board physics — no poker hands and no `chips × mult` scoring.
- **Total Readability**: Pure `simulateMove` previews every step, bounce, capture, pin, and enemy threat before you commit a move.
- **Headless Core**: `src/core/` and `src/data/` have zero React or DOM dependencies, driven by a deterministic Mulberry32 PRNG and an ordered `GameEvent[]` queue.
- **Dark Geometric Tactile Aesthetic**: High-contrast slate/neon geometry, crisp SVG pieces, trajectory arrows, and procedural Web Audio feedback.

## Stack

- **TypeScript** (strict)
- **Vite** + **React**
- **SVG / Canvas** + **Web Audio API**
- **Vitest** (unit & architectural guard tests)
- **Biome** (fast lint & format checks)
- **GitHub Actions** (CI + GitHub Pages deployment)

## Architecture

```text
src/core/   Pure simulation engine (zero DOM/React)
src/data/   Static catalogs for pieces, mutations, encounters, bosses, tiles
src/audio/  Procedural Web Audio synth reacting to GameEvent[]
src/ui/     React presentation, SVG board, preview overlay, Event Queue player
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/GDD.md](docs/GDD.md), [AGENTS.md](AGENTS.md), and [FACTORY.md](FACTORY.md).

## Local Development

```bash
npm install
npm run dev          # Start Vite dev server
npm run typecheck    # Strict TypeScript check
npm run lint         # Biome lint & format check
npm run test:run     # Run Vitest suite once
npm run build        # Typecheck + production build to dist/
```

## Milestone Roadmap

| Milestone | Scope | Status |
| --- | --- | --- |
| **M1** | Motor Core y Tablero Parametrizable | In progress |
| **M2** | UI Básica + Sistema de Preview | Planned |
| **M3** | Primeras Sinergias Geométricas | Planned |
| **M4** | Bucle de Run, Salas y Coronación Mutante | Planned |
| **M5** | Jefes de Acto y Modificadores de Casilla | Planned |
| **M6** | Juice y Pulido Sensorial | Planned |
