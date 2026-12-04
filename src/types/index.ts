/**
 * Shared type definitions for ROSARADOX.
 *
 * Coordinates: a cell is addressed by its index `y * width + x`.
 * x grows to the right, y grows downwards ("U" means y - 1).
 */

export type Direction = 'U' | 'D' | 'L' | 'R';

export const DIRECTIONS: readonly Direction[] = ['U', 'D', 'L', 'R'];

export type ChapterId = 1 | 2 | 3;

export interface ChapterDef {
  id: ChapterId;
  /** Short roman numeral style label, e.g. "I". */
  numeral: string;
  title: string;
  subtitle: string;
  /** Accent color used on the level select screen. */
  accent: string;
}

/**
 * Raw level definition as authored in `src/data/levels.ts`.
 *
 * Map legend (one character per cell):
 *   .  floor
 *   #  solid wall (indestructible)
 *   %  cracked wall (destroyed by a paradox blast)
 *   S  start / time gate (all actors spawn here, paradox-free cell)
 *   E  exit portal (only the player can use it)
 *   a b c  pressure plates (linked to the door with the same upper-case letter)
 *   A B C  doors (open while any linked plate is pressed or the doorway is occupied)
 *   > < ^ v  laser turrets facing right / left / up / down
 */
export interface LevelDef {
  id: number;
  chapter: ChapterId;
  name: string;
  /** Short tutorial hint shown above the board. */
  hint: string;
  /** Maximum number of player moves per loop. */
  moveLimit: number;
  /** Total number of loops available (first loop + echo loops). */
  maxLoops: number;
  map: readonly string[];
}

/** Level definition converted into fast lookup tables used by the engine. */
export interface ParsedLevel {
  def: LevelDef;
  width: number;
  height: number;
  size: number;
  start: number;
  exit: number;
  /** solid[cell] is true for indestructible walls. */
  solid: boolean[];
  crackCells: number[];
  plateCells: number[];
  plateChannels: number[];
  doorCells: number[];
  doorChannels: number[];
  turretCells: number[];
  turretDirs: Direction[];
  /** cell -> index into the matching *Cells array, or -1. */
  crackAt: number[];
  plateAt: number[];
  doorAt: number[];
  turretAt: number[];
  /** Number of distinct plate/door channels (a = 0, b = 1, c = 2). */
  channelCount: number;
}

export type DeathCause = 'laser' | 'paradox';

export interface DeathInfo {
  cause: DeathCause;
  tick: number;
  cell: number;
}

export interface ActorState {
  /** Echo index (0 = oldest echo). The player always has the highest id. */
  id: number;
  isPlayer: boolean;
  pos: number;
  /** Position before the last tick, used for collision checks and animations. */
  prevPos: number;
  alive: boolean;
  death: DeathInfo | null;
}

export interface Beam {
  turret: number;
  dir: Direction;
  /** Cells the beam passes through, in order, excluding the turret itself. */
  cells: number[];
  /** Cell of the actor the beam struck this tick, if any. */
  hitCell: number | null;
}

export type LoopStatus = 'playing' | 'won' | 'dead' | 'exhausted';

export type GameEvent =
  | { kind: 'move'; actor: number; from: number; to: number }
  | { kind: 'blocked'; actor: number; at: number; dir: Direction }
  | { kind: 'paradox'; centers: number[]; area: number[]; colliders: number[] }
  | { kind: 'crackDestroyed'; crack: number; cell: number }
  | { kind: 'turretDestroyed'; turret: number; cell: number }
  | { kind: 'zap'; turret: number; actor: number; cell: number }
  | { kind: 'death'; actor: number; cause: DeathCause; cell: number }
  | { kind: 'plate'; plate: number; pressed: boolean }
  | { kind: 'door'; door: number; open: boolean }
  | { kind: 'win'; cell: number };

/** Complete, immutable snapshot of one loop at a given tick. */
export interface WorldState {
  tick: number;
  actors: ActorState[];
  crackIntact: boolean[];
  turretAlive: boolean[];
  platePressed: boolean[];
  doorOpen: boolean[];
  beams: Beam[];
  status: LoopStatus;
  /** Events produced by the tick that led to this snapshot. */
  events: GameEvent[];
}

export interface GameState {
  level: ParsedLevel;
  /** Recorded move lists of previous loops (index 0 = first loop). */
  echoes: Direction[][];
  /** Moves made by the player in the current loop. */
  moves: Direction[];
  /** timeline[t] is the world after t ticks of the current loop. */
  timeline: WorldState[];
}

export interface LevelRecord {
  /** Number of loops used in the best completion. */
  loops: number;
  /** Total moves (all loops) used in the best completion. */
  moves: number;
}

export interface Settings {
  sound: boolean;
  haptics: boolean;
}

export interface Progress {
  /** Highest level id the player may enter. */
  unlocked: number;
  completed: Record<string, LevelRecord>;
  settings: Settings;
}
