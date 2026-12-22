import { createHash } from 'node:crypto';
import path from 'node:path';

// matches `ARG BUN_VERSION` in the service Dockerfile: a hash built under another Bun version
// is not comparable across environments
export const PINNED_BUN_VERSION = '1.5.0';

const DEFAULT_ENTRYPOINT = path.resolve(
  import.meta.dirname,
  '../../../libs/game/idle-core/src/replay.ts',
);

export async function loadEngineHash(entrypoint: string = DEFAULT_ENTRYPOINT): Promise<string> {
  requirePinnedBunVersion();

  // the bundle's source comments hold paths relative to the working directory: minifying whitespace
  // drops them, so every directory gives the same hash
  const result = await Bun.build({
    entrypoints: [entrypoint],
    minify: { whitespace: true },
    sourcemap: 'none',
    target: 'bun',
  });

  if (!result.success) {
    const messages = result.logs.map((log) => log.message).join('\n');

    throw new Error(`failed to build the engine bundle for hashing:\n${messages}`);
  }

  const outputs = await Promise.all(
    result.outputs.map(async (output) => ({ path: output.path, text: await output.text() })),
  );

  outputs.sort((left, right) => left.path.localeCompare(right.path));

  const hash = createHash('sha256');

  for (const output of outputs) {
    hash.update(output.text);
  }

  hash.update(`\nbun:${PINNED_BUN_VERSION}`);

  return hash.digest('hex');
}

function requirePinnedBunVersion(): void {
  if (Bun.version !== PINNED_BUN_VERSION) {
    throw new Error(
      `the engine hash requires bun ${PINNED_BUN_VERSION} to be comparable across environments, but this process is running bun ${Bun.version}`,
    );
  }
}
