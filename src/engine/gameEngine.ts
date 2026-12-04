/**
 * ROSARADOX deterministic game engine.
 *
 * The engine is completely free of React / React Native imports so it can be
 * used both by the app and by the level verification script (scripts/).
 *
 * Rules implemented here (one "tick" = one player move):
 *  1. Every living actor moves at the same time. Echoes replay the moves that
 *     were recorded in their loop; when their recording ends they stay parked.
 *     A move into a wall, closed door, cracked wall or turret is blocked and the
 *     actor stays in place (for the player such a swipe is rejected entirely).
 *  2. Paradox: two or more actors ending on the same cell (except the start
 *     time gate) or swapping cells with each other collide. Every collision
 *     cell explodes in a 3x3 area: cracked walls and turrets in the area are
 *     destroyed and every actor inside is erased. If the player is erased the
 *     loop collapses.
 *  3. Plates & doors: a door is open while any plate of its channel is occupied
 *     by a living actor, or while someone stands in the doorway.
 *  4. Lasers: every intact turret fires along its direction. The beam stops at
 *     walls, closed doors, cracked walls and turrets, and destroys the first
 *     actor it reaches (so an echo can shield an actor standing behind it).
 *  5. The player wins by standing on the exit portal alive at the end of a tick.
 */
import {
  ActorState,
  Beam,
  DeathInfo,
  Direction,
  GameEvent,
  GameState,
  LevelDef,
  LoopStatus,
  ParsedLevel,
  WorldState,
} from '../types';

export const DIR_DELTA: Record<Direction, { dx: number; dy: number }> = {
  U: { dx: 0, dy: -1 },
  D: { dx: 0, dy: 1 },
  L: { dx: -1, dy: 0 },
  R: { dx: 1, dy: 0 },
};

const TURRET_CHARS: Record<string, Direction> = { '>': 'R', '<': 'L', '^': 'U', v: 'D' };
const PLATE_CHARS = 'abc';
const DOOR_CHARS = 'ABC';

/** The subset of world state that decides whether a cell blocks movement / beams. */
interface BlockState {
  crackIntact: boolean[];
  turretAlive: boolean[];
  doorOpen: boolean[];
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

export function cellX(level: ParsedLevel, cell: number): number {
  return cell % level.width;
}

export function cellY(level: ParsedLevel, cell: number): number {
  return Math.floor(cell / level.width);
}

/** Returns the neighbouring cell index in a direction, or -1 when off the grid. */
export function neighbor(level: ParsedLevel, cell: number, dir: Direction): number {
  const x = cellX(level, cell) + DIR_DELTA[dir].dx;
  const y = cellY(level, cell) + DIR_DELTA[dir].dy;
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return -1;
  return y * level.width + x;
}

/** All cells of the 3x3 blast areas around the given centers (deduplicated). */
export function blastArea(level: ParsedLevel, centers: readonly number[]): number[] {
  const area: number[] = [];
  for (const center of centers) {
    const cx = cellX(level, center);
    const cy = cellY(level, center);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= level.width || y >= level.height) continue;
        const cell = y * level.width + x;
        if (!area.includes(cell)) area.push(cell);
      }
    }
  }
  return area;
}

export function parseDirections(text: string): Direction[] {
  const out: Direction[] = [];
  for (const ch of text.replace(/[\s,]/g, '')) {
    if (ch !== 'U' && ch !== 'D' && ch !== 'L' && ch !== 'R') {
      throw new Error(`Invalid direction "${ch}" in "${text}"`);
    }
    out.push(ch);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Level parsing
// ---------------------------------------------------------------------------

export function parseLevel(def: LevelDef): ParsedLevel {
  const height = def.map.length;
  if (height < 4) throw new Error(`Level ${def.id}: map is too small`);
  const width = def.map[0].length;
  def.map.forEach((row, y) => {
    if (row.length !== width) {
      throw new Error(`Level ${def.id}: row ${y} has length ${row.length}, expected ${width}`);
    }
  });

  const size = width * height;
  const solid: boolean[] = new Array(size).fill(false);
  const crackAt: number[] = new Array(size).fill(-1);
  const plateAt: number[] = new Array(size).fill(-1);
  const doorAt: number[] = new Array(size).fill(-1);
  const turretAt: number[] = new Array(size).fill(-1);
  const crackCells: number[] = [];
  const plateCells: number[] = [];
  const plateChannels: number[] = [];
  const doorCells: number[] = [];
  const doorChannels: number[] = [];
  const turretCells: number[] = [];
  const turretDirs: Direction[] = [];
  let start = -1;
  let exit = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = def.map[y][x];
      const cell = y * width + x;
      if (ch === '.') continue;
      if (ch === '#') {
        solid[cell] = true;
      } else if (ch === '%') {
        crackAt[cell] = crackCells.length;
        crackCells.push(cell);
      } else if (ch === 'S') {
        if (start >= 0) throw new Error(`Level ${def.id}: more than one start`);
        start = cell;
      } else if (ch === 'E') {
        if (exit >= 0) throw new Error(`Level ${def.id}: more than one exit`);
        exit = cell;
      } else if (PLATE_CHARS.includes(ch)) {
        plateAt[cell] = plateCells.length;
        plateCells.push(cell);
        plateChannels.push(PLATE_CHARS.indexOf(ch));
      } else if (DOOR_CHARS.includes(ch)) {
        doorAt[cell] = doorCells.length;
        doorCells.push(cell);
        doorChannels.push(DOOR_CHARS.indexOf(ch));
      } else if (ch in TURRET_CHARS) {
        turretAt[cell] = turretCells.length;
        turretCells.push(cell);
        turretDirs.push(TURRET_CHARS[ch]);
      } else {
        throw new Error(`Level ${def.id}: unknown map character "${ch}" at ${x},${y}`);
      }
    }
  }

  if (start < 0) throw new Error(`Level ${def.id}: missing start (S)`);
  if (exit < 0) throw new Error(`Level ${def.id}: missing exit (E)`);

  const channelCount = Math.max(-1, ...plateChannels, ...doorChannels) + 1;
  for (let ch = 0; ch < channelCount; ch++) {
    const hasPlate = plateChannels.includes(ch);
    const hasDoor = doorChannels.includes(ch);
    if (hasPlate !== hasDoor) {
      throw new Error(`Level ${def.id}: channel ${PLATE_CHARS[ch]} needs both a plate and a door`);
    }
  }
  if (def.moveLimit < 1 || def.maxLoops < 1) {
    throw new Error(`Level ${def.id}: moveLimit and maxLoops must be positive`);
  }

  const level: ParsedLevel = {
    def,
    width,
    height,
    size,
    start,
    exit,
    solid,
    crackCells,
    plateCells,
    plateChannels,
    doorCells,
    doorChannels,
    turretCells,
    turretDirs,
    crackAt,
    plateAt,
    doorAt,
    turretAt,
    channelCount,
  };

  const initial = createInitialWorld(level, 0);
  if (initial.beams.some((beam) => beam.hitCell !== null)) {
    throw new Error(`Level ${def.id}: the start cell must not be inside a laser beam`);
  }
  return level;
}

// ---------------------------------------------------------------------------
// Core simulation
// ---------------------------------------------------------------------------

/** True when an actor (or a laser beam) can enter the cell. */
export function isPassable(level: ParsedLevel, state: BlockState, cell: number): boolean {
  if (level.solid[cell]) return false;
  const crack = level.crackAt[cell];
  if (crack >= 0 && state.crackIntact[crack]) return false;
  const turret = level.turretAt[cell];
  if (turret >= 0 && state.turretAlive[turret]) return false;
  const door = level.doorAt[cell];
  if (door >= 0 && !state.doorOpen[door]) return false;
  return true;
}

function computeSwitches(
  level: ParsedLevel,
  actors: readonly ActorState[],
): { platePressed: boolean[]; doorOpen: boolean[] } {
  const platePressed = level.plateCells.map(() => false);
  const doorOccupied = level.doorCells.map(() => false);
  for (const actor of actors) {
    if (!actor.alive) continue;
    const plate = level.plateAt[actor.pos];
    if (plate >= 0) platePressed[plate] = true;
    const door = level.doorAt[actor.pos];
    if (door >= 0) doorOccupied[door] = true;
  }
  const channelOn: boolean[] = new Array(level.channelCount).fill(false);
  platePressed.forEach((pressed, i) => {
    if (pressed) channelOn[level.plateChannels[i]] = true;
  });
  const doorOpen = level.doorCells.map((_, i) => channelOn[level.doorChannels[i]] || doorOccupied[i]);
  return { platePressed, doorOpen };
}

function traceBeams(level: ParsedLevel, state: BlockState, actors: readonly ActorState[]): Beam[] {
  const occupied = new Set<number>();
  for (const actor of actors) {
    if (actor.alive) occupied.add(actor.pos);
  }
  const beams: Beam[] = [];
  for (let t = 0; t < level.turretCells.length; t++) {
    if (!state.turretAlive[t]) continue;
    const dir = level.turretDirs[t];
    const cells: number[] = [];
    let hitCell: number | null = null;
    let cell = neighbor(level, level.turretCells[t], dir);
    while (cell >= 0 && isPassable(level, state, cell)) {
      cells.push(cell);
      if (occupied.has(cell)) {
        hitCell = cell;
        break;
      }
      cell = neighbor(level, cell, dir);
    }
    beams.push({ turret: t, dir, cells, hitCell });
  }
  return beams;
}

/** World at tick 0 of a loop with `echoCount` echoes (all actors on the start). */
export function createInitialWorld(level: ParsedLevel, echoCount: number): WorldState {
  const actors: ActorState[] = [];
  for (let i = 0; i <= echoCount; i++) {
    actors.push({
      id: i,
      isPlayer: i === echoCount,
      pos: level.start,
      prevPos: level.start,
      alive: true,
      death: null,
    });
  }
  const crackIntact = level.crackCells.map(() => true);
  const turretAlive = level.turretCells.map(() => true);
  const switches = computeSwitches(level, actors);
  const beams = traceBeams(level, { crackIntact, turretAlive, doorOpen: switches.doorOpen }, actors);
  return {
    tick: 0,
    actors,
    crackIntact,
    turretAlive,
    platePressed: switches.platePressed,
    doorOpen: switches.doorOpen,
    beams,
    status: 'playing',
    events: [],
  };
}

/**
 * Advances the world by one tick.
 * `echoes[i]` is the recording replayed by actor i; the last actor is the
 * player, who performs `playerMove` (null = no input, used by tooling only).
 */
export function stepWorld(
  level: ParsedLevel,
  world: WorldState,
  echoes: readonly (readonly Direction[])[],
  playerMove: Direction | null,
): WorldState {
  const moveIndex = world.tick;
  const tick = world.tick + 1;
  const count = world.actors.length;
  const events: GameEvent[] = [];
  const from: number[] = new Array(count);
  const to: number[] = new Array(count);
  const moved: boolean[] = new Array(count).fill(false);

  // 1. Simultaneous movement.
  for (let i = 0; i < count; i++) {
    const actor = world.actors[i];
    from[i] = actor.pos;
    to[i] = actor.pos;
    if (!actor.alive) continue;
    const dir = actor.isPlayer ? playerMove : (echoes[actor.id]?.[moveIndex] ?? null);
    if (dir === null) continue;
    const target = neighbor(level, actor.pos, dir);
    if (target < 0 || !isPassable(level, world, target)) {
      events.push({ kind: 'blocked', actor: i, at: actor.pos, dir });
      continue;
    }
    to[i] = target;
    moved[i] = true;
    events.push({ kind: 'move', actor: i, from: actor.pos, to: target });
  }

  const alive = world.actors.map((actor) => actor.alive);
  const deaths: (DeathInfo | null)[] = world.actors.map((actor) => actor.death);

  // 2. Paradox detection: shared cell (outside the time gate) or head-on swap.
  const centers: number[] = [];
  const colliders: number[] = [];
  const addCenter = (cell: number) => {
    if (!centers.includes(cell)) centers.push(cell);
  };
  const addCollider = (actor: number) => {
    if (!colliders.includes(actor)) colliders.push(actor);
  };
  for (let i = 0; i < count; i++) {
    if (!alive[i]) continue;
    for (let j = i + 1; j < count; j++) {
      if (!alive[j]) continue;
      if (to[i] === to[j]) {
        if (to[i] !== level.start) {
          addCenter(to[i]);
          addCollider(i);
          addCollider(j);
        }
      } else if (moved[i] && moved[j] && to[i] === from[j] && to[j] === from[i]) {
        addCenter(from[i]);
        addCenter(from[j]);
        addCollider(i);
        addCollider(j);
      }
    }
  }

  const crackIntact = world.crackIntact.slice();
  const turretAlive = world.turretAlive.slice();
  if (centers.length > 0) {
    const area = blastArea(level, centers);
    events.push({ kind: 'paradox', centers, area, colliders });
    for (const cell of area) {
      const crack = level.crackAt[cell];
      if (crack >= 0 && crackIntact[crack]) {
        crackIntact[crack] = false;
        events.push({ kind: 'crackDestroyed', crack, cell });
      }
      const turret = level.turretAt[cell];
      if (turret >= 0 && turretAlive[turret]) {
        turretAlive[turret] = false;
        events.push({ kind: 'turretDestroyed', turret, cell });
      }
    }
    for (let i = 0; i < count; i++) {
      if (alive[i] && area.includes(to[i])) {
        alive[i] = false;
        deaths[i] = { cause: 'paradox', tick, cell: to[i] };
        events.push({ kind: 'death', actor: i, cause: 'paradox', cell: to[i] });
      }
    }
  }

  const actors: ActorState[] = world.actors.map((actor, i) => ({
    id: actor.id,
    isPlayer: actor.isPlayer,
    pos: to[i],
    prevPos: from[i],
    alive: alive[i],
    death: deaths[i],
  }));

  // 3. Doors react to plates, then 4. lasers fire.
  let switches = computeSwitches(level, actors);
  const beams = traceBeams(level, { crackIntact, turretAlive, doorOpen: switches.doorOpen }, actors);
  for (const beam of beams) {
    if (beam.hitCell === null) continue;
    for (const actor of actors) {
      if (!actor.alive || actor.pos !== beam.hitCell) continue;
      events.push({ kind: 'zap', turret: beam.turret, actor: actor.id, cell: beam.hitCell });
      if (actor.death === null) {
        actor.death = { cause: 'laser', tick, cell: beam.hitCell };
      }
    }
  }
  for (const actor of actors) {
    if (actor.alive && actor.death !== null) {
      actor.alive = false;
      events.push({ kind: 'death', actor: actor.id, cause: 'laser', cell: actor.pos });
    }
  }

  // Doors re-evaluate after laser casualties.
  switches = computeSwitches(level, actors);
  switches.platePressed.forEach((pressed, plate) => {
    if (pressed !== world.platePressed[plate]) events.push({ kind: 'plate', plate, pressed });
  });
  switches.doorOpen.forEach((open, door) => {
    if (open !== world.doorOpen[door]) events.push({ kind: 'door', door, open });
  });

  // 5. Loop status.
  const player = actors[count - 1];
  let status: LoopStatus;
  if (!player.alive) {
    status = 'dead';
  } else if (player.pos === level.exit) {
    status = 'won';
    events.push({ kind: 'win', cell: player.pos });
  } else if (tick >= level.def.moveLimit) {
    status = 'exhausted';
  } else {
    status = 'playing';
  }

  return {
    tick,
    actors,
    crackIntact,
    turretAlive,
    platePressed: switches.platePressed,
    doorOpen: switches.doorOpen,
    beams,
    status,
    events,
  };
}

/** Replays a full loop and returns every intermediate world (index = tick). */
export function simulateTimeline(
  level: ParsedLevel,
  echoes: readonly (readonly Direction[])[],
  moves: readonly Direction[],
): WorldState[] {
  const timeline: WorldState[] = [createInitialWorld(level, echoes.length)];
  for (const move of moves) {
    timeline.push(stepWorld(level, timeline[timeline.length - 1], echoes, move));
  }
  return timeline;
}

// ---------------------------------------------------------------------------
// Game-level API (used by the UI)
// ---------------------------------------------------------------------------

export function newGame(level: ParsedLevel): GameState {
  return { level, echoes: [], moves: [], timeline: [createInitialWorld(level, 0)] };
}

export function currentWorld(game: GameState): WorldState {
  return game.timeline[game.timeline.length - 1];
}

export function playerActor(world: WorldState): ActorState {
  return world.actors[world.actors.length - 1];
}

export function loopNumber(game: GameState): number {
  return game.echoes.length + 1;
}

export function isFinalLoop(game: GameState): boolean {
  return game.echoes.length >= game.level.def.maxLoops - 1;
}

export function movesLeft(game: GameState): number {
  return game.level.def.moveLimit - game.moves.length;
}

export function canMove(game: GameState, dir: Direction): boolean {
  const world = currentWorld(game);
  if (world.status !== 'playing') return false;
  const target = neighbor(game.level, playerActor(world).pos, dir);
  return target >= 0 && isPassable(game.level, world, target);
}

/** Applies a player move. Returns null when the move is not allowed. */
export function applyMove(game: GameState, dir: Direction): GameState | null {
  if (!canMove(game, dir)) return null;
  const next = stepWorld(game.level, currentWorld(game), game.echoes, dir);
  return { ...game, moves: [...game.moves, dir], timeline: [...game.timeline, next] };
}

/** A loop can be turned into an echo when it has moves and echo slots remain. */
export function canRewind(game: GameState): boolean {
  return game.moves.length > 0 && currentWorld(game).status !== 'won' && !isFinalLoop(game);
}

/** Records the current loop as a new echo and starts the next loop. */
export function rewind(game: GameState): GameState | null {
  if (!canRewind(game)) return null;
  const echoes = [...game.echoes, game.moves.slice()];
  return { ...game, echoes, moves: [], timeline: [createInitialWorld(game.level, echoes.length)] };
}

export function canResetLoop(game: GameState): boolean {
  return game.moves.length > 0 && currentWorld(game).status !== 'won';
}

/** Restarts the current loop without recording it (keeps existing echoes). */
export function resetLoop(game: GameState): GameState {
  return {
    ...game,
    moves: [],
    timeline: [createInitialWorld(game.level, game.echoes.length)],
  };
}

export function canUndo(game: GameState): boolean {
  return currentWorld(game).status !== 'won' && (game.moves.length > 0 || game.echoes.length > 0);
}

/**
 * Undo removes the last move of the current loop. At the very start of a loop
 * it reverts the last rewind instead (the previous loop becomes active again).
 */
export function undo(game: GameState): GameState | null {
  if (!canUndo(game)) return null;
  if (game.moves.length > 0) {
    return { ...game, moves: game.moves.slice(0, -1), timeline: game.timeline.slice(0, -1) };
  }
  const echoes = game.echoes.slice(0, -1);
  const moves = game.echoes[game.echoes.length - 1].slice();
  return { ...game, echoes, moves, timeline: simulateTimeline(game.level, echoes, moves) };
}

/** Next recorded move of an echo, or null when the echo is parked / gone. */
export function echoNextMove(game: GameState, echoIndex: number): Direction | null {
  const world = currentWorld(game);
  const actor = world.actors[echoIndex];
  if (!actor || actor.isPlayer || !actor.alive) return null;
  return game.echoes[echoIndex]?.[world.tick] ?? null;
}

/** Cells visited by an actor in the current loop (up to its death cell). */
export function actorTrail(game: GameState, actorIndex: number): number[] {
  const trail: number[] = [];
  for (const world of game.timeline) {
    const actor = world.actors[actorIndex];
    if (!actor) break;
    trail.push(actor.pos);
    if (!actor.alive) break;
  }
  return trail;
}

/** Total number of moves across all recorded loops plus the current loop. */
export function totalMoves(game: GameState): number {
  return game.echoes.reduce((sum, rec) => sum + rec.length, 0) + game.moves.length;
}
