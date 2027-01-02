import { rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { importRules } from '@vers/scripts/import-rules';
import { reportUnexpectedError, startAppErrorReporting } from '@vers/telemetry-otel/app';
import { createBackgroundWork, readOptionalText, systemClock } from '@zgeoff/std';
import { z } from 'zod';
import { startApp } from './start-app';
import { buildFileCommand } from './system/build-file-command';
import { buildPageCommand } from './system/build-page-command';
import { buildUnpackCommand } from './system/build-unpack-command';

interface DesktopParts extends Pick<
  Parameters<typeof startApp>[0],
  'downloads' | 'folder' | 'openEngine' | 'site'
> {
  // the address that the releases of the app are under
  readonly releases: string;

  // takes the faults of a released build. One that nobody released only writes them to its log.
  readonly errorReports: string;

  // starts a command of the system, which outlives this program
  readonly startCommand: (command: ReadonlyArray<string>) => void;
}

// the number of a released build, in a file beside its program
const buildSchema = z.coerce.number().int().positive();

// The app's program on this computer: its standard input and output are the window, and its sign-in
// and its files are the system's own.
export async function startDesktop(parts: DesktopParts): Promise<void> {
  const system = process.platform === 'win32' ? 'windows' : 'linux';
  const background = createBackgroundWork({ onError: recordFault });

  const text = await readOptionalText(join(dirname(process.execPath), 'build.txt'));

  const build = text === undefined ? null : buildSchema.parse(text);

  if (build !== null) {
    startAppErrorReporting(parts.errorReports, {
      environment: 'desktop',
      release: `desktop-${build}`,
      homeFolder: homedir(),
    });
  }

  return startApp({
    site: parts.site,
    folder: parts.folder,
    downloads: parts.downloads,
    openEngine: parts.openEngine,
    importRules,
    clock: systemClock,
    keychain: Bun.secrets,
    random: (byteCount) => crypto.getRandomValues(new Uint8Array(byteCount)),
    send: (request) => fetch(request),
    listen: (answer) => {
      const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: answer });

      return {
        port: Number(server.url.port),
        stop: () => {
          background.run('stop the sign-in listener', () => server.stop());
        },
      };
    },
    openPage: (address) => {
      parts.startCommand(buildPageCommand(system, address));
    },
    showFile: (path) => {
      parts.startCommand(buildFileCommand(system, path));
    },
    release:
      build === null
        ? null
        : {
            build,
            releases: parts.releases,
            system,
            unpack: async (bytes, folder) => {
              const archive = join(folder, 'archive');

              await writeFile(archive, bytes);

              const unpacking = Bun.spawn([...buildUnpackCommand(system, archive, folder)], {
                stdio: ['ignore', 'ignore', 'inherit'],
                windowsHide: true,
              });

              const exitCode = await unpacking.exited;

              if (exitCode !== 0) {
                throw new Error(`The newer build did not unpack: exit code ${exitCode}`);
              }

              await rm(archive);
            },
          },
    input: console,
    writeLine: (line) => {
      process.stdout.write(`${line}\n`);
    },
    recordFault,
  });
}

function recordFault(fault: unknown) {
  console.error(fault);

  reportUnexpectedError(fault);
}
