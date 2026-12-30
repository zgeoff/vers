import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { buildFilePaths } from './build-file-paths';
import { placeRestoredFile } from './restore/place-restored-file';
import { restoreFile } from './restore/restore-file';
import type { ServerFile } from './types';

// Runs the service beside its copier until the service ends or `signal` stops it, and returns the
// exit code. A restore that finishes meanwhile stops both, and they start again on the restored file.
export async function startServerFile(
  file: ServerFile,
  command: string,
  signal: AbortSignal,
): Promise<number> {
  const paths = buildFilePaths(file.path);

  while (!signal.aborted) {
    const missing = !existsSync(file.path) && !existsSync(paths.restored);

    if (missing) {
      const restored = await restoreFile(file, null);

      console.log(JSON.stringify({ file: file.shape.name, ...restored }));

      if (restored.kind === 'failed') {
        return 1;
      }
    }

    if (existsSync(paths.restored)) {
      await waitForStart(file, paths.restored, signal);

      if (signal.aborted) {
        return 0;
      }

      await placeRestoredFile(file.path);
    }

    const code = await runService(file, command, signal);

    if (signal.aborted || !existsSync(paths.restored)) {
      return code;
    }
  }

  return 0;
}

const POLL_MS = 250;

async function waitForStart(file: ServerFile, restored: string, signal: AbortSignal) {
  while (!signal.aborted) {
    // Read it each time, because a second restore replaces the file and starts the wait again.
    const status = await stat(restored);

    if (file.clock.now() >= status.mtimeMs + file.waitMs) {
      return;
    }

    await Bun.sleep(POLL_MS);
  }
}

async function runService(file: ServerFile, command: string, signal: AbortSignal) {
  const restored = buildFilePaths(file.path).restored;

  const child = Bun.spawn(
    [file.litestream.binary, 'replicate', '-config', file.litestream.config, '-exec', command],
    { env: file.litestream.env, stdout: 'inherit', stderr: 'inherit' },
  );

  // Litestream passes the signal on to the service, waits for it, then sends the last changes.
  const stop = () => {
    child.kill('SIGTERM');
  };

  signal.addEventListener('abort', stop, { once: true });

  if (signal.aborted) {
    stop();
  }

  let stopping = false;

  const timer = setInterval(() => {
    if (!stopping && existsSync(restored)) {
      stopping = true;

      stop();
    }
  }, POLL_MS);

  try {
    return await child.exited;
  } finally {
    clearInterval(timer);

    signal.removeEventListener('abort', stop);
  }
}
