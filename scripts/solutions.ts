/**
 * Intended solutions, one move string per loop (U/D/L/R).
 * A loop that ends with the player dying on its last move is intentional:
 * that recording becomes an echo which repeats the sacrifice in later loops.
 */
export const SOLUTIONS: Record<number, readonly string[]> = {
  // Echo parks on the plate, player walks through the door.
  1: ['LL', 'RDDDLLD'],
  // Two parked echoes; loop 2 must route around echo 1 to avoid a paradox.
  2: ['UU', 'RUU', 'DRRRURRUU'],
  // Echo 1 holds door A, echo 2 runs through it to plate b.
  3: ['R', 'LUU', 'DRRDD'],
  // Loop 1 walks into the beam; in loop 2 the echo absorbs the shot.
  4: ['LLD', 'RRDDLLDD'],
  // Pincer: one shield on each side of the player at the same tick.
  5: ['LLDD', 'RRDD', 'DLRDDDD'],
  // One shield protects both the plate runner and the player.
  6: ['LLDD', 'RRDDDDR', 'DLRDDLLDD'],
  // Park an echo, crash into it, let the echoes repeat the crash.
  7: ['D', 'D', 'UDDDDD'],
  // The only blast centre that hits both the crack and the turret.
  8: ['DD', 'LDRD', 'RUDLDLDDD'],
  // Blast opens the seal, a third echo parks on the plate.
  9: ['UULL', 'LLUU', 'RUULLULU', 'DRRRUUUUUL'],
  // Blast opens the crack row, a third echo shields the beam crossing.
  10: ['D', 'UDD', 'LLDRDD', 'RRDLDDDL'],
};
