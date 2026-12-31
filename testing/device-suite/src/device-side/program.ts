import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { importRules } from '@vers/desktop/import-rules';
import { startProgram } from '@vers/desktop/start-program';
import type { PlayPorts } from '@vers/device';
import { StorageError } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { z } from 'zod';
import type { Control } from '../types';
import { startControl } from './start-control';

// The desktop's program, compiled as the app compiles it. It differs in its clock, in who is signed
// in, and in the faults that a test asks for. A window passes it the folder alone.
const [folder = '', given] = process.argv.slice(2);
const origin = given ?? process.env['SUITE_ORIGIN'] ?? '';

// a window reaches the same folder through a link, and is the same device
const deviceID = realpathSync(folder);
const signInSchema = z.strictObject({ accountID: z.string(), signInID: z.string() }).nullable();

const session: PlayPorts['session'] = {
  readSession: () => {
    const own = readSignIn();
    const probeCurrent = () => readSignIn()?.signInID === own?.signInID;

    return Promise.resolve(own && { accountID: own.accountID, deviceID, isCurrent: probeCurrent });
  },
};

const side = await startControl(origin, () => Promise.resolve(readSignIn()?.accountID ?? null));

let writes = 0;
let armed: Control['dieAt'] = null;

await startProgram({
  ...side.ports,
  folder,
  importRules,
  openEngine,
  session,
  input: console,
  writeLine: (line) => {
    process.stdout.write(`${line}\n`);
  },
});

process.exit(0);

function readSignIn() {
  const saved: unknown = JSON.parse(readFileSync(join(folder, 'session.json'), 'utf8'));

  return signInSchema.parse(saved);
}

function openEngine(path: string): Engine {
  const engine = openBunEngine(path);

  return {
    close: engine.close,
    all: (sql, values) => {
      const control = side.readControl();
      const dieAt = control.dieAt;
      const isWrite = sql.startsWith('INSERT OR REPLACE INTO device_rows');

      if (isWrite && control.isDiskFull) {
        throw new StorageError('The disk is full');
      }

      const rows = engine.all(sql, values);

      if (armed !== dieAt) {
        armed = dieAt;
        writes = 0;
      }

      if (isWrite && dieAt && dieAt.table === values[0]) {
        if (writes === dieAt.after) {
          process.kill(process.pid, 'SIGKILL');
        }

        writes += 1;
      }

      return rows;
    },
  };
}
