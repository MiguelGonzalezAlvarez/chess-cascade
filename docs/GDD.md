# Game Design Document — Chess Cascade (Project Gambit)

## 1. Visión del Juego

**Chess Cascade** (nombre en clave *Project Gambit*) es un *roguelike* táctico de ajedrez centrado en **reacciones en cadena geométricas**. El jugador comanda un pequeño escuadrón de piezas en un tablero parametrizable (6×6 por defecto) y dispone de un número limitado de movimientos por sala para derrotar al objetivo (eliminar al rey enemigo o limpiar el tablero).

La profundidad surge exclusivamente de la **geometría del ajedrez, la topología del tablero, las propiedades físicas de las piezas y las cadenas causales**. No existen mecánicas de póker ni sistemas genéricos de puntuación `chips × mult`.

## 2. Pilares de Diseño

1. **Legibilidad táctica absoluta**: Antes de confirmar cualquier jugada, el jugador ve la trayectoria exacta simulada (pasos, rebotes, perforaciones, empujones, capturas, clavadas detonadas y amenazas resultantes).
2. **Reacciones en cadena deterministas**: Un solo movimiento puede disparar rebotes en billar, rayos X, detonaciones de clavadas, explosiones póstumas, empujones de pistón y efectos de casilla en un orden estrictamente predecible.
3. **Motor *headless* puro**: Toda la simulación matemática vive separada del renderizado y genera una cola ordenada de eventos (`GameEvent[]`).
4. **Identidad visual oscura, geométrica y táctil**: Estética de pizarra oscura de alto contraste con acentos neón, piezas SVG limpias, flechas vectoriales nítidas y respuesta sonora/háptica procedural.

## 3. Reglas Base y Límites de Seguridad

- **Tablero parametrizable**: `cols × rows`, por defecto `6×6` (`a1`–`f6`).
- **Turnos**: El jugador mueve una pieza; la cola de eventos se resuelve por completo; si quedan enemigos vivos y no hay victoria, ejecuta el turno enemigo (`enemyIntent` precalculado y visible).
- **Objetivos de sala**:
  - `eliminate_king`: Capturar o destruir al rey enemigo.
  - `clear_board`: Eliminar todas las piezas enemigas.
- **Condición de derrota**: Se pierde el rey del jugador o se agotan `movesRemaining` sin completar el objetivo.
- **Límites de seguridad (`SafetyLimits`)**:
  - `maxBounces`: 10
  - `maxEventsPerTurn`: 50
  - `maxCheckRewardsPerRoom`: 3
  - `maxChainDepth`: 12
  Cuando se alcanza un tope se emite `CHAIN_CAP_REACHED` para evitar bucles infinitos.

## 4. Sinergias Geométricas (M3)

- **Rebote en Bordes / Billar**: Las piezas deslizantes (torre, alfil, dama) reflejan su vector de dirección al chocar contra el borde del tablero hasta `maxBounces`.
- **Ataque de Eco / Rayos X**: Permite perforar una o más piezas en línea recta emitiendo eventos `PIERCE` y afectando piezas detrás.
- **Clavada Explosiva (*Pin Bomb*)**: Detectar y detonar una clavada (*pin*) genera una reacción en cadena sobre la línea de ataque (`PIN_DETECTED` → `PIN_DETONATED` → `EXPLOSION`).
- **Contagio de Movimiento / Pistón**: Al mover o capturar, las piezas adyacentes son empujadas (`PIECE_PUSHED`) y pueden colisionar o activar casillas.
- **Venganza Póstuma y Materiales de Pieza**:
  - `normal`: Comportamiento estándar.
  - `golden`: Otorga oro adicional al capturar o ser destruida.
  - `reinforced`: Resiste un impacto adicional antes de caer.
  - `volatile`: Detona una explosión en cruz/entorno al ser destruida.

## 5. Bucle de Run, Jaque como Recurso y Coronación Mutante (M4)

- **Progresión por Actos y Salas**: Secuencia de encuentros con RNG determinista con semilla (`seed`).
- **Economía**: Oro obtenido mediante capturas, piezas/casillas doradas y recompensas de sala.
- **Jaque como recurso (*Perpetual Check*)**: Poner al rey enemigo en jaque otorga una recompensa (oro/movimiento/efecto), limitada a `maxCheckRewardsPerRoom: 3` por sala para evitar farmeo infinito.
- **Coronación Mutante**: Al alcanzar la última fila, un peón puede coronar en una pieza mutante especial:
  - **Dama de Cristal** (`crystal_queen`): Proyección de alto alcance con fragilidad/estallido geométrico.
  - **Caballo Eléctrico** (`electric_knight`): Salto en L que descarga energía sobre casillas/piezas adyacentes.
  - **Falso Rey** (`false_king`): Pieza táctica que altera amenazas y absorbe presión sin causar derrota inmediata si cae.
  - *(Adicional en catálogo)* **Peón Fantasma** (`ghost_pawn`): Variante con desplazamiento atravesando obstáculos.
- **Pantallas de transición**: Selección de recompensas/mutaciones entre salas, resumen de run y reinicio rápido.

## 6. Jefes de Acto y Modificadores de Casilla (M5)

### Casillas Especiales (`TileKind`)
- `normal`: Casilla estándar.
- `trampoline`: Impulsa/redirige piezas que caen sobre ella.
- `altar`: Altar de sacrificio que otorga beneficios al destruir una pieza en ella.
- `electrified`: Daña o encadena energía hacia piezas conectadas.
- `burning`: Daña o incendia piezas que terminan turno en ella.
- `golden`: Genera oro al ser pisada o al resolverse una captura en ella.

### Modificadores de Jefe (`BossModifierId`)
- `lateral_gravity_left` / `lateral_gravity_right`: Al final del turno, las piezas deslizan lateralmente (`GRAVITY_SLIDE`).
- `toroidal`: Los bordes opuestos se conectan (`WRAP_AROUND` en lugar de bloquear o rebotar).
- `mirror`: Simetría especular en el tablero que puede duplicar amenazas o generar ecos (`MIRROR_SPAWN`).

## 7. Juice y Pulido Sensorial (M6)

- **Audio procedural (Web Audio API)**: Sintetizador reactivo sin archivos externos, con tono ascendente progresivo por cada evento en una cadena.
- **Impacto visual**: *Hitstop* breve y *screen shake* escalado a la magnitud del evento (captura, explosión, clavada).
- **Partículas y curva de aceleración**: Efectos geométricos y aceleración gradual del ritmo de reproducción en combos largos.
- **Accesibilidad y responsive**: Navegación accesible, contraste alto, control de velocidad/pausa y soporte táctil/móvil.

## 8. Hoja de Ruta (Milestones)

| Milestone | Título | Alcance Principal |
| --- | --- | --- |
| **M1** | Motor Core y Tablero Parametrizable | Scaffold, CI/Pages, `src/core` completo, IA básica, tests unitarios |
| **M2** | UI Básica + Sistema de Preview | Tablero oscuro geométrico, SVG, flechas de trayectoria, reproductor de eventos |
| **M3** | Primeras Sinergias Geométricas | Hooks de mutación, Billar, Rayos X, Pin Bomb, Pistón, materiales |
| **M4** | Bucle de Run, Salas y Coronación Mutante | Catálogos `src/data`, progresión, Jaque como recurso, coronación mutante, pantallas de draft |
| **M5** | Jefes de Acto y Modificadores de Casilla | Casillas especiales y físicas de jefe (gravedad, toroidal, espejo) |
| **M6** | Juice y Pulido Sensorial | Web Audio procedural, hitstop, shake, partículas, accesibilidad y QA visual |
