import { z } from 'zod';
import { isServiceMachine } from './is-service-machine';
import type { AppRelease } from './types';

const releasesSchema = z.array(z.object({ Status: z.string(), Version: z.number() }));
const stringRecordSchema = z.record(z.string(), z.string()).readonly();

const machineConfigSchema = z
  .object({
    env: stringRecordSchema.optional(),
    image: z.string().optional(),
    metadata: stringRecordSchema.optional(),
    schedule: z.string().optional(),
  })
  .readonly();

const machinesSchema = z.array(z.object({ config: machineConfigSchema.optional() }).readonly());

// Fly's list holds each release's version and status but no commit, and a machine holds the commit,
// the image and the version of the release that made it. The newest complete release that a machine
// still runs is the one to go back to.
export function pickLatestRelease(releases: unknown, machines: unknown): AppRelease | null {
  const serviceMachines = machinesSchema
    .parse(machines)
    .filter((machine) => isServiceMachine(machine));

  const versions = releasesSchema
    .parse(releases)
    .filter((release) => release.Status === 'complete')
    .map((release) => release.Version)
    .toSorted((left, right) => right - left);

  for (const version of versions) {
    const config = serviceMachines.find(
      (machine) => machine.config?.metadata?.['fly_release_version'] === String(version),
    )?.config;

    const gitSHA = config?.env?.['GIT_SHA'];

    if (gitSHA !== undefined && config?.image !== undefined) {
      return { gitSHA, image: config.image };
    }
  }

  return null;
}
