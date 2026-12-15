import { z } from 'zod';
import { runFlyctl } from '../utils/run-flyctl';
import { isServiceMachine } from './is-service-machine';
import type { FleetImage } from './types';

// a machine deployed by digest (`repo@sha256:…`) carries no tag in its image_ref
const imageRefSchema = z
  .object({
    digest: z.string(),
    registry: z.string(),
    repository: z.string(),
    tag: z.string().optional(),
  })
  .readonly();

const stringRecordSchema = z.record(z.string(), z.string()).readonly();

const machineConfigSchema = z
  .object({ metadata: stringRecordSchema.optional(), schedule: z.string().optional() })
  .readonly();

const machineSchema = z
  .object({ config: machineConfigSchema.optional(), image_ref: imageRefSchema.optional() })
  .readonly();

const machinesSchema = z.array(machineSchema);

export async function readFleetImage(app: string): Promise<FleetImage | null> {
  const stdout = await runFlyctl(['machines', 'list', '--app', app, '--json']);

  const records = machinesSchema.parse(JSON.parse(stdout));

  const refs = records
    .filter((machine) => isServiceMachine(machine))
    .map((machine) => machine.image_ref)
    .filter((ref) => ref !== undefined);

  const [first] = refs;

  if (first === undefined || !refs.every((ref) => isSameImage(ref, first))) {
    return null;
  }

  // the digest names the image, and a tag only names it too when every machine carries the same
  // one
  const tags = new Set(refs.map((ref) => ref.tag ?? null));

  const [tag = null] = tags.size === 1 ? tags : [];

  return {
    digest: first.digest,
    repository: `${first.registry}/${first.repository}`,
    tag,
  };
}

type ImageRef = z.infer<typeof imageRefSchema>;

function isSameImage(left: Readonly<ImageRef>, right: Readonly<ImageRef>): boolean {
  return (
    left.registry === right.registry &&
    left.repository === right.repository &&
    left.digest === right.digest
  );
}
