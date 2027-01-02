import { z } from 'zod';
import { isServiceMachine } from './is-service-machine';
import type { AppMachine, AppState } from './types';

const stringRecordSchema = z.record(z.string(), z.string()).readonly();

const machineConfigSchema = z
  .object({
    env: stringRecordSchema.optional(),
    image: z.string().optional(),
    metadata: stringRecordSchema.optional(),
    schedule: z.string().optional(),
  })
  .readonly();

const machineCheckSchema = z
  .object({
    name: z.string(),
    status: z.string(),
  })
  .readonly();

const machineSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    state: z.string(),
    checks: z.array(machineCheckSchema).readonly().optional(),
    config: machineConfigSchema.optional(),
  })
  .readonly();

const machinesSchema = z.array(machineSchema);

export function parseAppState(json: unknown): AppState {
  const serviceRecords = machinesSchema.parse(json).filter((machine) => isServiceMachine(machine));

  const machines = serviceRecords.map((machine) => ({
    id: machine.id,
    state: machine.state,
    gitSHA: machine.config?.env?.['GIT_SHA'] ?? null,
    image: normalizeImage(machine.config?.image),
    checks: machine.checks ?? [],
  }));

  return {
    deployedSHA: pickDeployedSHA(machines),
    machines,
  };
}

// `flyctl deploy` records a tagged image as a bare tag, while `flyctl machine run`/`update` append
// the resolved `@sha256:…` digest, so a tagged image compares with the digest stripped. An image
// pinned by digest alone keeps it: without the digest, the ref names no image.
function normalizeImage(image: string | undefined): string | null {
  if (image === undefined) {
    return null;
  }

  const [name = image] = image.split('@');
  const hasTag = name.lastIndexOf(':') > name.lastIndexOf('/');

  return hasTag ? name : image;
}

function pickDeployedSHA(machines: ReadonlyArray<AppMachine>): string | null {
  const shas = new Set(machines.map((machine) => machine.gitSHA));

  if (shas.size !== 1) {
    return null;
  }

  return [...shas][0] ?? null;
}
