import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connectDevice, openProgramPort } from '@vers/link-worker';
import { openBunEngine } from '@vers/sqlite-bun';
import { createBackgroundWork } from '@zgeoff/std';
import { createTestPage } from '../pages/create-test-page';
import { savedRowSchema } from '../saved-row-schema';
import type { DeviceHome } from '../types';

type Program = Bun.Subprocess<'pipe', 'pipe', 'inherit'>;

// a program that a test killed takes no more lines, and its page hears of it from its output
const background = createBackgroundWork({ onError: () => {} });

// A folder on the disk, and the compiled program that plays from it. The program's window has one
// page, so a second page is the window of a second program on the same folder.
export function openProgramHome(program: string, url: URL): DeviceHome {
  const folder = mkdtempSync(join(tmpdir(), 'vers-device-'));

  const running = new Set<Program>();

  const endAll = async () => {
    const ending = [...running];

    for (const child of ending) {
      child.kill('SIGKILL');
    }

    await Promise.all(ending.map((child) => child.exited));
  };

  const withSave = <Answer>(work: (engine: ReturnType<typeof openBunEngine>) => Answer) => {
    const engine = openBunEngine(join(folder, 'play.db'));

    try {
      return work(engine);
    } finally {
      engine.close();
    }
  };

  writeSession(folder, null);

  return {
    folder,
    openPage: () => {
      const child = Bun.spawn([program, folder, url.origin], {
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'inherit',
      });

      running.add(child);

      background.run('forget a program that ended', async () => {
        await child.exited;

        running.delete(child);
      });

      const page = createTestPage(connectDevice(() => connectProgram(child)));

      return Promise.resolve({
        ...page,
        close: async () => {
          await child.stdin.end();

          await child.exited;
        },
      });
    },
    kill: endAll,
    waitForDeath: async () => {
      await Promise.all([...running].map((child) => child.exited));
    },
    signInAs: (accountID) => {
      const signedIn = accountID === null ? null : { accountID, signInID: crypto.randomUUID() };

      writeSession(folder, signedIn);

      return Promise.resolve();
    },
    readRows: () => {
      const rows = withSave((engine) =>
        engine.all('SELECT value FROM device_rows ORDER BY kind, owner, place', []),
      );

      return Promise.resolve(
        rows.map((row) => savedRowSchema.parse(JSON.parse(String(row['value'])))),
      );
    },
    writeRow: (row) => {
      withSave((engine) =>
        engine.all('INSERT OR REPLACE INTO device_rows VALUES (?, ?, ?, ?)', [
          row.table,
          row.id[0] ?? '',
          row.id[1] ?? '',
          JSON.stringify(row),
        ]),
      );

      return Promise.resolve();
    },
    eraseStorage: () => {
      rmSync(folder, { recursive: true });
      mkdirSync(folder);
      writeSession(folder, null);

      return Promise.resolve();
    },
    stop: async () => {
      await endAll();

      rmSync(folder, { recursive: true, force: true });
    },
  };
}

// a running program reads the file at any moment, and a rename never shows it half written
function writeSession(folder: string, signedIn: { accountID: string; signInID: string } | null) {
  const draft = join(folder, 'session.json.draft');

  writeFileSync(draft, JSON.stringify(signedIn));
  renameSync(draft, join(folder, 'session.json'));
}

function connectProgram(child: Program) {
  const port = openProgramPort((line) => {
    background.run('send a line', async () => {
      await child.stdin.write(`${line}\n`);
      await child.stdin.flush();
    });
  });

  background.run('read the lines of the program', async () => {
    try {
      await receiveLines(child.stdout, port.receive);
    } finally {
      port.close();
    }
  });

  return port;
}

async function receiveLines(output: ReadableStream<Uint8Array>, receive: (line: string) => void) {
  const decoder = new TextDecoder();

  let rest = '';

  for await (const chunk of output) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');

    rest = lines.pop() ?? '';

    for (const line of lines) {
      receive(line);
    }
  }
}
