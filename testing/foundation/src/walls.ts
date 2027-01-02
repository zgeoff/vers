import { accountsShape } from '@vers/accounts/tables';
import { featuresShape } from '@vers/feature/tables';
import { saveShape } from '@vers/local-game/tables';
import { gameShape } from '@vers/play/tables';
import { runWalls } from '@vers/scripts/run-walls';
import { startOnlineExample } from './start-online-example';

const shapes = [accountsShape, featuresShape, gameShape, saveShape];
let built = false;

// a job of the nightly removal passes all of its arguments as one
const args = process.argv.slice(2).flatMap((arg) => arg.split(' '));

process.exitCode = await runWalls(args, shapes, async () => {
  if (!built) {
    const build = Bun.spawn([process.execPath, 'scripts/src/bin/write-game-image.ts'], {
      stdout: 'inherit',
      stderr: 'inherit',
    });

    if ((await build.exited) !== 0) {
      throw new Error('check 5 — Cannot build the game image for feature examples.');
    }

    built = true;
  }

  return startOnlineExample();
});
