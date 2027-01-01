import { z } from 'zod';
import { isServiceMachine } from './is-service-machine';
import type { AppRelease } from './types';

const releasesSchema = z.array(z.object({ Status: z.string(), Version: z.number() }));
const stringRecordSchema = z.record(z.string(), z.string()).readonly();

const machineConfigSchema = z
  .object({
    env: stringRecordSchema.optional(),
    metadata: stringRecordSchema.optional(),
    schedule: z.string().optional(),
  })
  .readonly();

// the image that Fly resolved; `config.image` can hold a tag alone, which may name another image by
// the time of a roll back
const imageRefSchema = z
  .object({ digest: z.string().optional(), registry: z.string(), repository: z.string() })
  .readonly();

const machinesSchema = z.array(
  z
    .object({ config: machineConfigSchema.optional(), image_ref: imageRefSchema.optional() })
    .readonly(),
);

// Fly's list holds each release's version and status but no commit, and a machine holds the commit,
// the image and the version of the release that made it. The newest complete release that a machine
// still runs is the one to go back to.
export function pickLatestRelease(releases: unknown, machines: unknown): AppRelease | null {
  const complete = new Set(
    releasesSchema
      .parse(releases)
      .filter((release) => release.Status === 'complete')
      .map((release) => release.Version),
  );

  const [latest] = machinesSchema
    .parse(machines)
    .filter((machine) => isServiceMachine(machine))
    .flatMap((machine) => {
      const version = Number(machine.config?.metadata?.['fly_release_version']);
      const gitSHA = machine.config?.env?.['GIT_SHA'];
      const ref = machine.image_ref;

      return complete.has(version) && gitSHA !== undefined && ref?.digest !== undefined
        ? [{ gitSHA, image: `${ref.registry}/${ref.repository}@${ref.digest}`, version }]
        : [];
    })
    .toSorted((left, right) => right.version - left.version);

  return latest === undefined ? null : { gitSHA: latest.gitSHA, image: latest.image };
}
