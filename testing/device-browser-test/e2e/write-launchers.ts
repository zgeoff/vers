import { copyFileSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { BrowserType } from '@playwright/test';

interface OwnedProgram {
  // The launcher writes its PID to a file of this name
  readonly name: string;
  readonly executablePath: string;
}

interface Launchers {
  readonly executablePath: string;

  // In the order to stop them
  readonly programs: ReadonlyArray<OwnedProgram>;
}

export function writeLaunchers(
  type: BrowserType,
  executablePath: string,
  folder: string,
): Launchers {
  mkdirSync(folder);

  if (type.name() === 'webkit') {
    return writeWebKitLaunchers(executablePath, folder);
  }

  const program = { name: 'browser', executablePath };

  return { executablePath: writeLauncher(folder, program), programs: [program] };
}

// Playwright's WebKit starts through two scripts that find the next program beside themselves, and
// its network process holds the databases. This copies the scripts and links the rest, so the
// scripts start launchers in place of those two programs.
function writeWebKitLaunchers(executablePath: string, folder: string): Launchers {
  const source = join(dirname(executablePath), 'minibrowser-wpe');
  const target = join(folder, 'minibrowser-wpe');
  const script = join(folder, basename(executablePath));

  const programs = ['WPENetworkProcess', 'MiniBrowser'].map((name) => ({
    name,
    executablePath: join(source, 'bin', name),
  }));

  mkdirSync(join(target, 'bin'), { recursive: true });
  copyFileSync(executablePath, script);
  copyFileSync(join(source, 'MiniBrowser'), join(target, 'MiniBrowser'));
  linkOthers(source, target, ['MiniBrowser', 'bin']);

  linkOthers(
    join(source, 'bin'),
    join(target, 'bin'),
    programs.map((program) => program.name),
  );

  for (const program of programs) {
    writeLauncher(join(target, 'bin'), program);
  }

  return { executablePath: script, programs };
}

function linkOthers(source: string, target: string, except: ReadonlyArray<string>) {
  for (const name of readdirSync(source).filter((entry) => !except.includes(entry))) {
    symlinkSync(join(source, name), join(target, name));
  }
}

// Playwright gives no process handle on a browser that keeps its profile. This launcher writes its
// own PID, then becomes the program under that PID, with the arguments and environment it was given.
// It never writes over a PID, so a program that starts twice in one run fails.
const LAUNCHER = `#!/bin/sh
set -euC
printf '%s\\n' "$$" > "$OWNED_BROWSER_RUN/\${0##*/}"
program=$(readlink "$0.program")
exec "$program" "$@"
`;

function writeLauncher(folder: string, program: OwnedProgram) {
  const launcher = join(folder, program.name);

  symlinkSync(program.executablePath, `${launcher}.program`);
  writeFileSync(launcher, LAUNCHER, { mode: 0o700 });

  return launcher;
}
