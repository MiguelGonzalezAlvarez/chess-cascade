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
