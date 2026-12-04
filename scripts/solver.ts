/**
 * Search utilities used to verify ROSARADOX levels.
 *
 * Everything here drives the real engine (src/engine/gameEngine.ts), so a level
 * that passes verification behaves exactly the same way inside the app.
 */
import {
  createInitialWorld,
  isPassable,
  neighbor,
  parseDirections,
  stepWorld,
} from '../src/engine/gameEngine';
import { DIRECTIONS, Direction, ParsedLevel, WorldState } from '../src/types';

export interface SearchNode {
  world: WorldState;
  path: string;
}

export interface ReplayResult {
  ok: boolean;
  message: string;
  /** Final world of every loop, for debugging output. */
  finals: WorldState[];
}

/** Compact unique key of a world (doors and beams are derived from it). */
export function worldKey(world: WorldState): string {
  let key = `${world.tick}:`;
  for (const actor of world.actors) key += actor.alive ? `${actor.pos},` : 'x,';
  key += '|';
  for (const intact of world.crackIntact) key += intact ? '1' : '0';
  key += '|';
  for (const alive of world.turretAlive) key += alive ? '1' : '0';
  return key;
}

/** Same rule as the app: the player may only step into passable cells. */
export function playerCanMove(level: ParsedLevel, world: WorldState, dir: Direction): boolean {
  if (world.status !== 'playing') return false;
  const player = world.actors[world.actors.length - 1];
  const target = neighbor(level, player.pos, dir);
  return target >= 0 && isPassable(level, world, target);
}

/**
 * Replays an intended solution (one move string per loop) and checks that
 * every loop could really be played: each move must be legal, a loop may only
 * end with the player dead on its very last move, and the last loop must win.
 */
export function replaySolution(level: ParsedLevel, loops: readonly string[]): ReplayResult {
  const finals: WorldState[] = [];
  if (loops.length > level.def.maxLoops) {
    return { ok: false, message: `uses ${loops.length} loops, limit is ${level.def.maxLoops}`, finals };
  }
  const echoes: Direction[][] = [];
  for (let l = 0; l < loops.length; l++) {
    const moves = parseDirections(loops[l]);
    if (moves.length === 0) return { ok: false, message: `loop ${l + 1} is empty`, finals };
    if (moves.length > level.def.moveLimit) {
      return { ok: false, message: `loop ${l + 1} has ${moves.length} moves, limit ${level.def.moveLimit}`, finals };
    }
    let world = createInitialWorld(level, echoes.length);
    for (let i = 0; i < moves.length; i++) {
      if (!playerCanMove(level, world, moves[i])) {
        return {
          ok: false,
          message: `loop ${l + 1}: move ${i + 1} (${moves[i]}) is illegal (status ${world.status})`,
          finals,
        };
      }
      world = stepWorld(level, world, echoes, moves[i]);
    }
    finals.push(world);
    const isLast = l === loops.length - 1;
    if (isLast) {
      if (world.status !== 'won') {
        return { ok: false, message: `final loop ends with status "${world.status}"`, finals };
      }
    } else if (world.status === 'won') {
      return { ok: false, message: `loop ${l + 1} already wins (solution is longer than needed)`, finals };
    }
    echoes.push(moves);
  }
  return { ok: true, message: 'ok', finals };
}

/** Expands a set of worlds by one player move (all legal moves), deduplicated. */
function expand(
  level: ParsedLevel,
  echoes: readonly (readonly Direction[])[],
  frontier: readonly SearchNode[],
): { next: SearchNode[]; win: SearchNode | null } {
  const next: SearchNode[] = [];
  const seen = new Set<string>();
  for (const node of frontier) {
    if (node.world.status !== 'playing') continue;
    for (const dir of DIRECTIONS) {
      if (!playerCanMove(level, node.world, dir)) continue;
      const world = stepWorld(level, node.world, echoes, dir);
      const child: SearchNode = { world, path: node.path + dir };
      if (world.status === 'won') return { next, win: child };
      if (world.status !== 'playing') continue;
      const key = worldKey(world);
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(child);
    }
  }
  return { next, win: null };
}

/**
 * Breadth-first search over the player's moves in one loop with fixed echoes.
 * Returns the winning move string or null.
 */
export function searchLoop(
  level: ParsedLevel,
  echoes: readonly (readonly Direction[])[],
  start?: readonly SearchNode[],
): string | null {
  let frontier: readonly SearchNode[] = start ?? [{ world: createInitialWorld(level, echoes.length), path: '' }];
  while (frontier.length > 0) {
    const { next, win } = expand(level, echoes, frontier);
    if (win) return win.path;
    frontier = next;
  }
  return null;
}

/** Cells where a single echo could possibly influence the world. */
export function influenceCells(level: ParsedLevel): Set<number> {
  const cells = new Set<number>([...level.plateCells, ...level.doorCells]);
  level.turretCells.forEach((origin, t) => {
    let cell = neighbor(level, origin, level.turretDirs[t]);
    while (cell >= 0 && !level.solid[cell]) {
      cells.add(cell);
      cell = neighbor(level, cell, level.turretDirs[t]);
    }
  });
  return cells;
}

export interface OneEchoResult {
  echo: string;
  final: string;
}

/**
 * Exhaustive check: can the level be won with exactly one echo (two loops)?
 *
 * Every legal first-loop recording (every prefix of every legal walk, including
 * walks that end with the player dying) is tried as the echo. The search shares
 * work between recordings with a common prefix by carrying the second loop's
 * BFS frontier along the depth-first enumeration of recordings. Recordings that
 * never touch a plate, a door or a laser line cannot change the world and are
 * skipped (the zero-echo search covers them).
 */
export function searchOneEcho(level: ParsedLevel): OneEchoResult | null {
  const influence = influenceCells(level);
  const limit = level.def.moveLimit;
  const rootFrontier: SearchNode[] = [{ world: createInitialWorld(level, 1), path: '' }];

  const dfs = (
    recording: Direction[],
    loopOneWorld: WorldState,
    frontier: readonly SearchNode[],
    touched: boolean,
  ): OneEchoResult | null => {
    if (recording.length > 0 && touched) {
      // The recording ends here: the echo parks for the rest of the loop.
      const final = searchLoop(level, [recording], frontier);
      if (final !== null) return { echo: recording.join(''), final };
    }
    if (loopOneWorld.status !== 'playing' || recording.length >= limit) return null;
    for (const dir of DIRECTIONS) {
      if (!playerCanMove(level, loopOneWorld, dir)) continue;
      const nextLoopOne = stepWorld(level, loopOneWorld, [], dir);
      if (nextLoopOne.status === 'won') continue; // zero-echo solution, reported separately
      const nextRecording = [...recording, dir];
      const { next, win } = expand(level, [nextRecording], frontier);
      if (win) return { echo: nextRecording.join(''), final: win.path };
      const echoPos = nextLoopOne.actors[0].pos;
      const result = dfs(nextRecording, nextLoopOne, next, touched || influence.has(echoPos));
      if (result) return result;
    }
    return null;
  };

  return dfs([], createInitialWorld(level, 0), rootFrontier, false);
}

/** ASCII rendering of a world, handy for debugging level designs. */
export function renderWorld(level: ParsedLevel, world: WorldState): string {
  const rows: string[] = [];
  for (let y = 0; y < level.height; y++) {
    let row = '';
    for (let x = 0; x < level.width; x++) {
      const cell = y * level.width + x;
      const here = world.actors.filter((a) => a.alive && a.pos === cell);
      if (here.length > 0) {
        const top = here[here.length - 1];
        row += top.isPlayer ? '@' : String(top.id + 1);
        continue;
      }
      const original = level.def.map[y][x];
      const crack = level.crackAt[cell];
      const turret = level.turretAt[cell];
      const door = level.doorAt[cell];
      if (crack >= 0 && !world.crackIntact[crack]) row += ',';
      else if (turret >= 0 && !world.turretAlive[turret]) row += ',';
      else if (door >= 0 && world.doorOpen[door]) row += '_';
      else if (world.beams.some((b) => b.cells.includes(cell)) && original === '.') row += '-';
      else row += original;
    }
    rows.push(row);
  }
  return rows.join('\n');
}
