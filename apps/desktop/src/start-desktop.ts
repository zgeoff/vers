import { importRules } from '@vers/scripts/import-rules';
import { createBackgroundWork, systemClock } from '@zgeoff/std';
import { startApp } from './start-app';
import { buildFileCommand } from './system/build-file-command';
import { buildPageCommand } from './system/build-page-command';

interface DesktopParts extends Pick<
  Parameters<typeof startApp>[0],
  'downloads' | 'folder' | 'openEngine' | 'site'
> {
  // starts a command of the system, which outlives this program
  readonly startCommand: (command: ReadonlyArray<string>) => void;
}

// The app's program on this computer: its standard input and output are the window, and its sign-in
// and its files are the system's own.
export function startDesktop(parts: DesktopParts): Promise<void> {
  const system = process.platform === 'win32' ? 'windows' : 'linux';
  const background = createBackgroundWork({ onError: recordFault });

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
    input: console,
    writeLine: (line) => {
      process.stdout.write(`${line}\n`);
    },
    recordFault,
  });
}

function recordFault(fault: unknown) {
  console.error(fault);
}
