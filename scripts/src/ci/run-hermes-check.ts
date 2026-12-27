import { join } from 'node:path';
import { $ } from 'bun';
import { verifyFileHash } from './verify-file-hash';

interface HermesPins {
  readonly archiveSHA256: string;
  readonly runtimeSHA256: string;
}

export async function runHermesCheck(directory: string, pins: HermesPins): Promise<void> {
  const archive = join(directory, 'hermes-v260318099.0.9-linux-x64.tar.xz');
  const runtime = join(directory, 'bin/hermes');

  await verifyFileHash(archive, pins.archiveSHA256);
  await $`tar -xJf ${archive} -C ${directory}`;
  await verifyFileHash(runtime, pins.runtimeSHA256);

  const script = join(directory, 'check.js');

  const probe = `var vm = HermesInternal.getRuntimeProperties();
print([vm['OSS Release Version'], vm['Bytecode Version'], 6 * 7].join(' '));`;

  await Bun.write(script, probe);

  const result = await $`${runtime} ${script}`.text();

  if (result.trim() !== '260318099.0.9 99 42') {
    throw new Error(`Unexpected Hermes result: ${result}`);
  }
}
