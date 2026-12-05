import path from 'node:path';
import { $ } from 'bun';
import type { InfraStackResult } from './types';

interface InfraStackOptions {
  readonly args: ReadonlyArray<string>;
  readonly infraPath: string;

  // the wait before a retry; the default gives a download or a restarted plugin time to recover
  readonly retryDelayMs?: number;
}

const TRANSIENT_ATTEMPTS = 3;
const DEFAULT_RETRY_DELAY_MS = 15_000;

// one op process signs in once for every reference in .env.example, where 1Password throttled an
// action that signed in once per secret; op conceals each secret it resolved in its own streams,
// so the output comes from op, never from inside the command
export async function runInfraStack(
  options: Readonly<InfraStackOptions>,
): Promise<InfraStackResult> {
  for (let attempt = 1; ; attempt += 1) {
    const result = await runOnce(options);

    if (!isTransientFailure(result) || attempt >= TRANSIENT_ATTEMPTS) {
      return result;
    }

    console.error(
      `Pulumi or a provider plugin crashed; retrying the Pulumi command (attempt ${attempt + 1} of ${TRANSIENT_ATTEMPTS})`,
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

// Pulumi gives up after one attempt to download a bridged provider from github.com, and a provider
// plugin can exit mid-run on a panic or a dropped connection. Each run reads the state and the live
// resources again, so the command runs again after either.
const transientFailures = [
  /load plugin for \S+ provider .*github\.com: GET .* giving up/u,
  /could not load provider for resource/u,
  /^panic: /mu,
  /fatal error: /u,
  /\bgoroutine \d+ \[/u,
  /SIGSEGV|segmentation violation/u,
  /rpc error: code = (?:Unavailable|Canceled)/u,
  /error reading from server: EOF|transport is closing|connection reset by peer/u,
  /(?:resource monitor|plugin|provider)[^\n]* (?:exited|crashed|terminated) unexpectedly/u,
];

function isTransientFailure(result: Readonly<InfraStackResult>): boolean {
  const output = `${result.stdout}${result.stderr}`;

  return result.exitCode !== 0 && transientFailures.some((pattern) => pattern.test(output));
}
