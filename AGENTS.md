# AGENTS.md — Chess Cascade Engineering Rules

This repository is built using an AI Software Factory workflow. Every human or AI contributor MUST follow these invariants.

## 1. Architectural Invariants (Non-Negotiable)

- **Headless Core Purity**: `src/core/` and `src/data/` MUST have **zero** imports from `react`, `react-dom`, `lucide-react`, or any browser/DOM global (`window`, `document`, `HTMLElement`, `AudioContext`, `localStorage`, `requestAnimationFrame`).
- **Event Queue Determinism**: Game state mutations inside `src/core/engine.ts` emit a typed, ordered `GameEvent[]` queue. The UI never computes rules, collisions, bounces, explosions, or win/loss outcomes — it only replays events sequentially.
- **Pure Simulation (`simulateMove`)**: `simulateMove(state, move)` MUST be side-effect-free and NEVER mutate the input `GameState`, its pieces array, or its tiles map. All preview overlays consume `SimulationResult`.
- **Deterministic PRNG**: All randomness in `src/core/` flows through the Mulberry32 generator in `src/core/rng.ts` using `state.rngState`. Never call `Math.random()` inside `src/core/`.
- **Hook Lifecycle Order**: Mutations register hooks with deterministic numeric `priority` (lower runs first, tie-broken by mutation `id`). Lifecycle phases run in strict order:
  1. `onCalculateLegalMoves`
  2. `onBeforeMove`
  3. Move execution / ray steps / bounces / wraps / captures
  4. `onCapture` (per capture, inside chain)
  5. `onPieceDestroyed` (cascading chain triggers, bounded by `maxChainDepth`)
  6. `onCheck` (when enemy king is left in check, bounded by `maxCheckRewardsPerRoom`)
  7. `onPromote` (when a pawn reaches the last rank)
  8. `onAfterMove`
  9. `onTurnEnd` (after enemy turn resolution or end-of-turn physics like lateral gravity)
- **Safety Limits**: Always enforce `state.safety` (`maxBounces: 10`, `maxEventsPerTurn: 50`, `maxCheckRewardsPerRoom: 3`, `maxChainDepth: 12`). Emit `CHAIN_CAP_REACHED` instead of looping infinitely.
- **No Poker / No Generic `chips × mult`**: Design mechanics purely from chess geometry, board topology, piece properties, and causal chain reactions. Do NOT introduce poker hands, card suits, or Balatro-style `chips × mult` scoring formulas.

## 2. TypeScript & Code Style

- Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `noUnusedLocals: true`, `noUnusedParameters: true`).
- Avoid `any`, silent empty `catch {}` blocks, and non-null assertions where explicit checks belong.
- Run Biome (`npm run lint`) before committing.
- Preserve immutable updates on `GameState` snapshots.

## 3. Module Boundaries

- `src/core/`: Pure simulation engine, coordinate math, board helpers, move/ray calculation, threat/pin detection, PRNG, mutation registry, run progression logic.
- `src/data/`: Pure static catalogs (pieces, mutants, mutations, encounters, bosses, tiles). Zero DOM/React imports.
- `src/audio/`: Procedural Web Audio synthesizer reacting to `GameEvent` types.
- `src/ui/`: React presentation components, SVG board/pieces, trajectory preview overlays, animation event player, juice/particles.

## 4. Testing Conventions

- Every module in `src/core/` ships with focused Vitest unit tests under `src/core/__tests__/`.
- Include architectural guard tests asserting zero React/DOM imports and zero `Math.random()` calls in `src/core/` (and `src/data/` once added).
- Test edge cases: board corners, bounce caps, pin chains, toroidal wrapping, immutability of `simulateMove`, and deterministic replay from identical seeds.

## 5. Git, PR & Review Rules

- Never push feature work directly to `main`. Branch per milestone/feature (`feat/...`, `fix/...`, `docs/...`).
- Keep commits atomic and meaningful (Conventional Commits: `feat(core): ...`, `test(core): ...`, `chore: ...`).
- Every PR must pass:
  ```bash
  npm run typecheck && npm run lint && npm run test:run && npm run build
  ```
- Review is performed by a separate reviewer session against linked GitHub Issue acceptance criteria and these architectural invariants.
