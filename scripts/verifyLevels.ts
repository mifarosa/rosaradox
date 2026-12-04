/**
 * Level verification: `npm run verify-levels`
 *
 * For every level this script
 *   1. replays the intended solution through the real engine (each move must
 *      be legal, every non-final loop must be playable, the last loop must win);
 *   2. proves with an exhaustive search that the level cannot be won in a
 *      single loop (no echoes);
 *   3. for levels designed for three or more loops, proves with an exhaustive
 *      search over every possible first-loop recording that two loops (one
 *      echo) are not enough either.
 *
 * Levels 9 and 10 need four loops. That two echoes are not enough follows from
 * the rules: a paradox needs two echoes and erases both of them, while those
 * levels additionally need a living plate holder (9) or a laser shield (10)
 * after the blast. The exhaustive checks above still guarantee that no
 * shortcut with zero or one echo exists.
 */
import { LEVELS, PARSED_LEVELS } from '../src/data/levels';
import { replaySolution, searchLoop, searchOneEcho } from './solver';
import { SOLUTIONS } from './solutions';

const quick = process.argv.includes('--quick');
let failures = 0;

console.log(`Verifying ${LEVELS.length} levels${quick ? ' (quick mode: replay only)' : ''}\n`);

PARSED_LEVELS.forEach((level) => {
  const def = level.def;
  const started = Date.now();
  const lines: string[] = [];
  const solution = SOLUTIONS[def.id];
  let ok = true;

  if (!solution) {
    lines.push('missing intended solution');
    ok = false;
  } else {
    const replay = replaySolution(level, solution);
    lines.push(`solution (${solution.length} loops): ${replay.ok ? 'OK' : `FAIL - ${replay.message}`}`);
    ok = ok && replay.ok;

    if (!quick) {
      const single = searchLoop(level, []);
      lines.push(`single loop: ${single === null ? 'impossible (good)' : `SOLVABLE with ${single}`}`);
      ok = ok && single === null;

      if (solution.length >= 3) {
        const twoLoops = searchOneEcho(level);
        lines.push(
          `two loops: ${twoLoops === null ? 'impossible (good)' : `SOLVABLE with ${JSON.stringify(twoLoops)}`}`,
        );
        ok = ok && twoLoops === null;
      }
    }
  }

  if (!ok) failures++;
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`${ok ? 'PASS' : 'FAIL'}  #${def.id} ${def.name}  [${level.width}x${level.height}, ${def.moveLimit} moves, ${def.maxLoops} loops]  ${seconds}s`);
  lines.forEach((line) => console.log(`      ${line}`));
});

console.log(failures === 0 ? '\nAll levels verified.' : `\n${failures} level(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
