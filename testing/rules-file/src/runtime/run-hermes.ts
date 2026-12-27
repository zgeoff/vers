import { basename } from 'node:path';
import { runCommand } from './run-command';
import { writeHermesProgram } from './write-hermes-program';

export async function runHermes(
  engine: 'hermes-013' | 'hermes-v1',
  binary: string | undefined,
  path: string,
  fixturePath: string,
) {
  if (binary === undefined || binary === '') {
    throw new Error(`${engine} runtime required`);
  }

  const version = await runCommand([binary, '--version']);

  if (!version.includes('Hermes') || basename(binary) === 'hermesc') {
    throw new Error('Expected the Hermes runtime CLI');
  }

  if (engine === 'hermes-013' && !/\b0\.13\.0\b/u.test(version)) {
    throw new Error('Expected Hermes 0.13.0');
  }

  if (engine === 'hermes-v1' && !/\b260318099\.0\.9\b/u.test(version)) {
    throw new Error('Expected hermes-v260318099.0.9');
  }

  const program = await writeHermesProgram(path, fixturePath, engine);

  console.log(engine, version.trim(), program);

  return runCommand([binary, program]);
}
