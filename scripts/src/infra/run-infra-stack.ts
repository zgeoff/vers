import path from 'node:path';
import { $ } from 'bun';
import type { InfraStackResult } from './types';

interface InfraStackOptions {
  readonly args: ReadonlyArray<string>;
  readonly infraPath: string;

  // the wait before a retry; the default gives GitHub's release downloads time to recover
  readonly retryDelayMs?: number;
}

const PROVIDER_DOWNLOAD_ATTEMPTS = 3;
const DEFAULT_RETRY_DELAY_MS = 15_000;

// Pulumi downloads the bridged Neon and Axiom providers from github.com the first time a run
// loads them, gives up after one attempt, and fails the whole command on a failed download
const providerDownloadFailure = /load plugin for \S+ provider .*github\.com: GET .* giving up/u;

// one op process signs in once for every reference in .env.example, where 1Password throttled an
// action that signed in once per secret; op conceals each secret it resolved in its own streams,
// so the output comes from op, never from inside the command
export async function runInfraStack(
  options: Readonly<InfraStackOptions>,
): Promise<InfraStackResult> {
  for (let attempt = 1; ; attempt += 1) {
    const result = await runOnce(options);

    const isDownloadFailure =
      result.exitCode !== 0 && providerDownloadFailure.test(`${result.stdout}${result.stderr}`);

    if (!isDownloadFailure || attempt >= PROVIDER_DOWNLOAD_ATTEMPTS) {
      return result;
    }

    console.error(
      `a provider download failed; retrying the Pulumi command (attempt ${attempt + 1} of ${PROVIDER_DOWNLOAD_ATTEMPTS})`,
    );

    await Bun.sleep(options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  }
}

const pulumiStackPath = path.resolve(import.meta.dirname, '../bin/pulumi-stack.ts');

async function runOnce(options: Readonly<InfraStackOptions>): Promise<InfraStackResult> {
  const result = await $`op run --env-file=.env.example -- bun ${pulumiStackPath} ${options.args}`
    .cwd(options.infraPath)
    .nothrow()
    .quiet();

  return {
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
}
