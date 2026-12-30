import { $ } from 'bun';

interface PinImageRefOptions {
  readonly retryDelaysMs?: ReadonlyArray<number>;
}

// ghcr.io has answered "not found" for an image the images job pushed minutes before, and served it
// on the next read, so a failed read is tried again before the release stops on it. The waits add
// up to under a minute, which only a truly missing image pays.
const DEFAULT_RETRY_DELAYS_MS: ReadonlyArray<number> = [2000, 5000, 10_000, 20_000];

// A tag in the registry can be pushed again, so a ref that two jobs resolve apart can name two
// images. The digest names one image for good: the job that resolves a stored image pins it, and
// every later job runs the pinned ref.
export async function pinImageRef(ref: string, options?: PinImageRefOptions): Promise<string> {
  const retryDelaysMs = options?.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;

  let read = await readImageDigest(ref);

  let retryCount = 0;

  for (const delayMs of retryDelaysMs) {
    if (read.digest !== null) {
      break;
    }

    console.warn(
      `${ref} has no stored image yet, reading it again in ${delayMs} ms: ${read.problem}`,
    );

    await Bun.sleep(delayMs);

    read = await readImageDigest(ref);

    retryCount += 1;
  }

  if (read.digest === null) {
    throw new Error(`${ref} has no stored image to pin: ${read.problem}`);
  }

  if (retryCount > 0) {
    console.warn(`${ref} found after ${retryCount} retries`);
  }

  const repository = ref.slice(0, ref.lastIndexOf(':'));

  return `${repository}@${read.digest}`;
}

type DigestRead =
  | { readonly digest: string; readonly problem: null }
  | { readonly digest: null; readonly problem: string };

async function readImageDigest(ref: string): Promise<DigestRead> {
  const result = await $`docker buildx imagetools inspect ${ref} --format ${'{{.Manifest.Digest}}'}`
    .nothrow()
    .quiet();

  const digest = result.stdout.toString().trim();

  if (result.exitCode !== 0 || !/^sha256:[0-9a-f]{64}$/u.test(digest)) {
    return { digest: null, problem: result.stderr.toString().trim() || digest };
  }

  return { digest, problem: null };
}
