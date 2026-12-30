import { basename, resolve } from 'node:path';
import type { RouterContract } from '@orpc/contract';
import { z } from 'zod';
import { readContractSnapshot } from '../read-contract-snapshot';

const moduleSchema = z.object({
  contract: z.custom<RouterContract>((value) => typeof value === 'object' && value !== null),
});

const folder = process.cwd();

const source: unknown = await import(resolve(folder, 'src/index.ts'));

const module = moduleSchema.parse(source);

const snapshot = await readContractSnapshot(basename(folder), module.contract);

await Bun.write(resolve(folder, 'contract.json'), snapshot);
