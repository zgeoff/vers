import { dirname } from 'node:path';
import { prepareHermes, prepareLegacyHermes } from './prepare-hermes';
import { writeHermesProgram } from './write-hermes-program';

const legacyHash = 'ae13b09993b46ae44d85880cc2adebf76290adb52ee0f7fad9f0dde270a2eb08';
const archiveHash = 'a33be01e27cd03d3d0b37acdfd0a5e8965489b99e2452cf93c7aecebef4bc4ac';
const runtimeHash = 'd8e2a691b6ad8fb71da4e0e958fa51ecdb458b669104d0e6b76535b1d34c58a0';

export async function runHermes(
  engine: 'hermes-013' | 'hermes-v1',
  runtime: string | undefined,
  path: string,
  fixturePath: string,
) {
  if (runtime === undefined || runtime === '') {
    throw new Error(`${engine} runtime required`);
  }

  const run =
    engine === 'hermes-013'
      ? await prepareLegacyHermes(runtime, legacyHash)
      : await prepareHermes(runtime, dirname(path), archiveHash, runtimeHash);

  const version = await run(['--version']);

  if (!version.includes('Hermes')) {
    throw new Error('Expected the Hermes runtime CLI');
  }

  if (engine === 'hermes-013' && !/HBC bytecode version:\s*96\b/u.test(version)) {
    throw new Error('Expected Hermes 0.13.0 with HBC 96');
  }

  if (engine === 'hermes-v1' && !/\b260318099\.0\.9\b/u.test(version)) {
    throw new Error('Expected hermes-v260318099.0.9');
  }

  const program = await writeHermesProgram(path, fixturePath, engine);

  console.log(engine, version.trim(), program);

  const args = engine === 'hermes-013' ? ['-Xes6-class', program] : [program];

  return run(args);
}
