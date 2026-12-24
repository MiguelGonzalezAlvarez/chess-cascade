# FACTORY.md — AI Software Factory Process

`chess-cascade` (Project Gambit) is developed with a structured **6-stage AI Software Factory** workflow inspired by Mastra AI Software Factory principles: explicit intake, clear contracts, isolated feature branches, independent review, and traceable GitHub artifacts.

## 1. Pipeline Stages

```text
Intake -> Triage -> Planning -> Building -> Review -> Done
```

| Stage | GitHub Label | Owner | Exit Criteria |
| --- | --- | --- | --- |
| **Intake** | `stage:intake` | `factory-pm` / Human | Raw goal captured as structured GitHub issue(s) |
| **Triage** | `stage:triage` | `factory-pm` | Labeled with type, priority (`p0`–`p2`), milestone, and dependencies |
| **Planning** | `stage:planning` | `factory-pm` / `core-architect` | Acceptance criteria checklist defined; shared contracts frozen |
| **Building** | `stage:building` | Feature Authors | Implemented on feature branch with granular commits + passing checks |
| **Review** | `stage:review` | `reviewer` (independent) | Diff audited, invariants verified, CI/tests/build green, visual QA (for UI) |
| **Done** | `stage:done` | `reviewer` / `factory-pm` | PR merged (`--merge` preserving history), linked issues closed |

## 2. Recorded Human Approval Gates

The following decisions were explicitly approved before execution:

- **Repository**: Public GitHub repo `MiguelGonzalezAlvarez/chess-cascade`
- **Tech Stack**: TypeScript (strict) + Vite + React + SVG/Canvas + Web Audio API + Vitest + Biome
- **Visual Direction**: **Dark geometric tactile** (high-contrast slate/neon palette, crisp SVG geometry and trajectory arrows)
- **Workflow**: Full GitHub PR workflow (labels, milestones M1–M6, epics, atomic issues, branch PRs, independent PR review, CI & GitHub Pages deployment)
- **Game Scope**: Full M1–M6 roadmap strictly derived from `docs/GDD.md` (zero poker mechanics, zero generic `chips × mult` scoring)

## 3. Specialized Agent Roles

| Role | Responsibility | Boundaries |
| --- | --- | --- |
| `factory-pm` | Repo bootstrap, labels, milestones M1–M6, epics/issues, lifecycle tracking | Does not edit application source code |
| `core-architect` | Scaffold, CI/Pages, Factory docs, `src/core/` M1 engine & stable contracts | Owns M1 foundation & core contracts |
| `synergy-dev` | Geometric mutation hooks & chain synergies (M3) | Builds against `src/core/types.ts` contracts |
| `run-data-dev` | Data catalogs, run loop, boss physics & tile modifiers (M4–M5) | Keeps `src/data/` and `src/core/` DOM-free |
| `ui-dev` | Dark geometric tactile board, SVG pieces, preview overlay, Event Queue player (M2, M4–M5 UI) | Never embeds rules logic in React |
| `juice-dev` | Procedural Web Audio, hitstop, screen shake, particles, accessibility (M6) | Consumes `GameEvent[]` only |
| `reviewer` | Independent PR reviewer (separate session) running checks & visual QA | Never edits feature code; reviews & merges |

## 4. Branch & Worktree Strategy

- `main` always stays green, deployable to GitHub Pages, and protected by CI.
- Authors work on dedicated branches (`feat/m1-core-engine`, `feat/m2-ui-preview`, etc.) and isolated working copies when running in parallel.
- PRs are merged with `--merge` (not squash) so every milestone's granular commit history stays auditable.
- Reviews execute in a detached worktree or clean checkout so author worktrees are never modified.

## 5. Review Separation & Quality Gates

Every PR must include:
1. Reference to linked GitHub Issue(s) (`Closes #N` or `Refs #N`).
2. Passing local & CI verification:
   - `npm run typecheck`
   - `npm run lint`
   - `npm run test:run`
   - `npm run build`
3. Explicit verification by `reviewer` against `AGENTS.md` invariants (zero DOM in `src/core/` & `src/data/`, pure `simulateMove`, deterministic RNG, safety caps, no poker/`chips × mult`).
4. For UI PRs, headless browser screenshot inspection before merge.

## 6. Factory PR Log & Lessons Learned

| PR | Branch | Scope | Author | Merge Commit | Linked Issues |
| --- | --- | --- | --- | --- | --- |
| `#39` | `feat/m1-core-engine` | M1 headless core, coords, PRNG, moves, threats, AI, tests | `core-architect` | `e00f1af` | Epic `#1`, `#7`–`#13` |
| `#40` | `feat/m4-run-data-promotions` | M4 `src/data/*` catalogs, `run.ts`, `promotion.ts`, tests | `run-data-dev` | `0f2f365` | `#25`, `#26`, `#28` |
| `#41` | `feat/m6-audio-juice` | M6 Web Audio synth, hitstop/shake timing, `FxLayer` | `juice-dev` | `b0b724c` | `#35`, `#36`, `#37` |
| `#42` | `feat/m3-m5-synergies-bosses` | M3 geometric mutations, M5 tiles/bosses, check rewards | `synergy-dev` | `2fce7ca` | `#18`–`#24`, `#27`, `#30`–`#33` |
| `#43` | `feat/m2-ui-preview` | M2 dark geometric tactile board, SVG pieces, preview overlay | `ui-dev` | `12882f2` | `#14`–`#17` |
| *(final)* | `feat/full-mvp-integration` | End-to-end M1–M6 wiring, mutant effects, tests & docs | `core-architect` | *pending* | `#29`, `#34`, `#38` |

### Key Lessons Captured

1. **Freeze core contracts early**: Designing `src/core/types.ts` for all 6 milestones upfront allowed 4 parallel workers (`synergy-dev`, `run-data-dev`, `ui-dev`, `juice-dev`) to merge PRs `#40`–`#43` with zero merge conflicts.
2. **Isolate mutations from default tests**: Exposing `registerCoreMutations()` separately kept M1's isolated registry tests deterministic while enabling full synergies at app bootstrap.
3. **Track secondary chain kills via `WeakMap<HookContext, string[]>`**: Avoided breaking `MutationHooks` signatures while ensuring `SimulationResult.destroyedIds` reflects secondary Pin Bomb / explosion kills for preview crosshairs.
4. **Separate review worktrees & real browser QA**: Running `reviewer` in detached worktrees caught subtle visual/API details (e.g., `enemyIntent` arrow tip length, GitHub Pages repo enablement) without disturbing author branches.
5. **Enforce purity with automated tests**: Checking `src/core/` and `src/data/` for forbidden imports/globals (`react`, `window`, `document`, `AudioContext`, `Math.random`) guarantees the headless architecture stays intact across every PR.
