import type { DeployTarget } from './types';

interface ImageBuildOptions {
  readonly concurrency: number;
  readonly run: (target: DeployTarget) => Promise<string>;
  readonly targets: ReadonlyArray<DeployTarget>;
}

// builds the image of every target that has a dockerfile, whatever its staleness, so a run that
// passed its tests holds one stored image for each app; one failed build never stops the others
export async function applyImageBuilds(
  options: Readonly<ImageBuildOptions>,
): Promise<ReadonlyArray<string>> {
  const queue = options.targets.filter((target) => target.dockerfile !== undefined);
  const refs: Array<string> = [];
  const failures: Array<unknown> = [];

  const drain = async (): Promise<void> => {
    for (let target = queue.shift(); target !== undefined; target = queue.shift()) {
      try {
        const ref = await options.run(target);

        refs.push(ref);
      } catch (error) {
        console.error(`✗ ${target.app} — the build failed: ${String(error)}`);
        failures.push(error);
      }
    }
  };

  await Promise.all(Array.from({ length: options.concurrency }, drain));

  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} image build(s) failed`);
  }

  return refs.toSorted();
}
