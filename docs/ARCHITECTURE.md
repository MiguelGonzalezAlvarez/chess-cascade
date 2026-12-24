# Architecture — Chess Cascade (Headless Simulation Core)

## 1. High-Level Design

Chess Cascade separates **deterministic simulation** from **presentation and audio**:

```text
src/core/   Pure TypeScript simulation engine (zero DOM, zero React, zero Math.random)
src/data/   Pure static catalogs for pieces, mutants, mutations, encounters, bosses, tiles
src/audio/  Procedural Web Audio synthesizer driven by GameEvent[]
src/ui/     React + SVG/Canvas presentation layer & sequential Event Queue player
```

```mermaid
flowchart LR
    UI["src/ui (React + SVG)"] -->|CandidateMove| ENG["src/core/engine.ts"]
    ENG -->|SimulationResult| PREVIEW["Trajectory Preview Overlay"]
    ENG -->|"{ state, events }"| PLAYER["Event Queue Player"]
    PLAYER -->|per-event| UI
    PLAYER -->|per-event| AUDIO["src/audio (Web Audio)"]
    DATA["src/data (Catalogs)"] --> ENG
    DATA --> UI
```

## 2. `simulateMove` / `executeMove` / Event Queue Replay

```mermaid
sequenceDiagram
    participant UI as React UI
    participant SIM as engine.simulateMove
    participant EXEC as engine.executeMove
    participant HOOK as Mutation Hook Registry
    participant Q as Event Queue Player
    participant SFX as Web Audio Synth

    UI->>SIM: Hover / Select (state, move)
    SIM->>SIM: cloneState(state) (pure, never mutates input)
    SIM->>HOOK: Dispatch lifecycle hooks (bounded by SafetyLimits)
    SIM-->>UI: SimulationResult (pathSegments, events, threats, pins, previewState)

    UI->>EXEC: Confirm move (state, move)
    EXEC->>HOOK: Run lifecycle + capture/pin/promotion/check resolution
    EXEC-->>UI: { state: nextState, events: GameEvent[], result }
    UI->>Q: Enqueue events sequentially
    loop For each GameEvent
        Q->>UI: Animate step / bounce / capture / explosion / shake
        Q->>SFX: Trigger procedural note (ascending pitch by combo index)
    end
```

## 3. Mutation Hook Lifecycle

Registered mutations live in an ordered registry sorted by `(priority ASC, id ASC)`.

| Order | Hook | Trigger Point | Typical Use (M3–M5) |
| --- | --- | --- | --- |
| 1 | `onCalculateLegalMoves` | Move generation | Billar bounce allowance, Ghost Pawn pass-through, Rayos X pierce |
| 2 | `onBeforeMove` | Before moving piece leaves `from` | Pre-move buffs, teleport/override checks |
| 3 | `onCapture` | When a piece captures another | Echo damage, Gold extraction, Piston push |
| 4 | `onPieceDestroyed` | Whenever any piece leaves the board | Volatile explosion, Venganza Póstuma, Altar sacrifice |
| 5 | `onCheck` | After evaluating enemy king check | Perpetual Check reward (capped by `maxCheckRewardsPerRoom`) |
| 6 | `onPromote` | When pawn reaches last rank | Mutant promotion modifiers |
| 7 | `onAfterMove` | Immediately after player move resolves | Tile effects, post-move chain triggers |
| 8 | `onTurnEnd` | After enemy turn completes | Lateral gravity slides, burning tiles |

## 4. Coordinate & Ray-Tracing Math

- **Origin**: `(0, 0)` is bottom-left (`a1`). `col` increases east (`+1` → `a..f`), `row` increases north (`+1` → `1..6`).
- **Generic N×M**: All checks parameterize against `BoardConfig { cols, rows }`. Algebraic notation supports arbitrary column counts (`a..z`).
- **Bounce Reflection**:
  - Exiting horizontally (`col < 0` or `col >= cols`) negates `dx` (`vec = { dx: -dx, dy }`) and reflects one step back inside the boundary.
  - Exiting vertically (`row < 0` or `row >= rows`) negates `dy` (`vec = { dx, dy: -dy }`).
  - Corner impacts negate both `dx` and `dy`.
  - Every reflection increments the bounce counter and emits a `bounce` `PathSegment` / `BOUNCE` event, halting at `maxBounces`.
- **Toroidal Wrap**:
  - `wrapCoord(c, cfg) = { col: ((c.col % cols) + cols) % cols, row: ((c.row % rows) + rows) % rows }`.
  - Marks segment kind as `'wrap'` and emits `WRAP_AROUND`.
- **Mirror Symmetry**:
  - Horizontal axis mirror: `{ col: cols - 1 - col, row }`.
- **Distances**:
  - Manhattan: `|dc| + |dr|`
  - Chebyshev: `max(|dc|, |dr|)`

## 5. Threat Projection & Pin Detection

- `computeThreatMap(state, team)` projects all attacks from `team` (honoring ray-tracing rules and knight/king/pawn vectors) and returns:
  - `attackedCoords`: Set/map of coordinate keys attacked by which piece IDs.
  - `threatsByPiece`: Attackers targeting each square.
- `detectPins(state, attackingTeam)`:
  - Scans sliding attackers (`rook`, `bishop`, `queen`, `crystal_queen`) along their unit vectors.
  - Finds the exact pattern: `attacker -> [empty]* -> single enemy piece (pinned) -> [empty]* -> high-value target behind (same team as pinned, prioritizing king)`.
  - Emits structured `PinInfo` (`pinnerId`, `pinnedId`, `targetId`, `lineCoords`, `direction`).

## 6. Module Boundaries (M1–M6)

| Module | Milestone | Responsibility |
| --- | --- | --- |
| `src/core/types.ts` | M1 (contract) | Stable interfaces, unions, events, hooks, catalogs for M1–M6 |
| `src/core/coords.ts` | M1 | N×M coordinate utilities, notation, bounce, wrap, mirror |
| `src/core/rng.ts` | M1 | Deterministic Mulberry32 PRNG |
| `src/core/board.ts` | M1 | Immutable `GameState` creation & CRUD helpers |
| `src/core/moves.ts` | M1 | Legal move generation & configurable ray tracer |
| `src/core/threats.ts` | M1 | Threat map, check queries, pin detection |
| `src/core/engine.ts` | M1 | Hook registry, `simulateMove`, `executeMove`, enemy AI, safety limits |
| `src/data/*` | M4 | Pure catalogs (pieces, mutants, mutations, encounters, bosses, tiles) |
| `src/ui/*` | M2, M4–M5 | Dark geometric tactile board, SVG pieces, preview overlay, Event Queue player |
| `src/audio/*` | M6 | Procedural Web Audio synthesizer |

## 7. Safety Limits

| Limit | Default | Behavior When Hit |
| --- | --- | --- |
| `maxBounces` | `10` | Stops ray tracing further reflections |
| `maxEventsPerTurn` | `50` | Emits `CHAIN_CAP_REACHED` and halts event emission |
| `maxCheckRewardsPerRoom` | `3` | Stops issuing `CHECK_REWARD` events for the room |
| `maxChainDepth` | `12` | Stops recursive destruction/hook chains and emits `CHAIN_CAP_REACHED` |
