import { $ } from 'bun';

// A tag in the registry can be pushed again, so a ref that two jobs resolve apart can name two
// images. The digest names one image for good: the job that resolves a stored image pins it, and
// every later job runs the pinned ref.
export async function pinImageRef(ref: string): Promise<string> {
  const result = await $`docker buildx imagetools inspect ${ref} --format ${'{{.Manifest.Digest}}'}`
    .nothrow()
    .quiet();

  const digest = result.stdout.toString().trim();

  if (result.exitCode !== 0 || !/^sha256:[0-9a-f]{64}$/u.test(digest)) {
    throw new Error(
      `${ref} has no stored image to pin: ${result.stderr.toString().trim() || digest}`,
    );
  }

  const repository = ref.slice(0, ref.lastIndexOf(':'));

  return `${repository}@${digest}`;
}
