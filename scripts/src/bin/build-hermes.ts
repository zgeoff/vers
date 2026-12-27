import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { $ } from 'bun';
import inputs from '../../hermes/inputs.json';
import outputs from '../../hermes/outputs.json';
import { runHermesCheck } from '../ci/run-hermes-check';
import { verifyFileHash } from '../ci/verify-file-hash';

const directory = await mkdtemp(join(tmpdir(), 'hermes-'));

const recipe = resolve(import.meta.dir, '../../hermes');
const source = join(directory, 'source.tar.gz');
const icuLicense = join(directory, 'icu-LICENSE');
const pythonLicense = join(directory, 'python-LICENSE');

await $`curl -qfsSL --proto =https --retry 2 https://codeload.github.com/meta/hermes/tar.gz/${inputs.revision} -o ${source}`;
await verifyFileHash(source, inputs.sourceSHA256);
await $`curl -qfsSL --proto =https --retry 2 https://raw.githubusercontent.com/unicode-org/icu/${inputs.icuRevision}/LICENSE -o ${icuLicense}`;
await verifyFileHash(icuLicense, inputs.icuLicenseSHA256);
await $`curl -qfsSL --proto =https --retry 2 https://raw.githubusercontent.com/python/cpython/${inputs.pythonRevision}/LICENSE -o ${pythonLicense}`;
await verifyFileHash(pythonLicense, inputs.pythonLicenseSHA256);

const certificates = '/etc/ssl/certs/ca-certificates.crt';

const mounts = [
  `${certificates}:${certificates}:ro`,
  `${recipe}:/recipe:ro`,
  `${source}:/source.tar.gz:ro`,
  `${directory}:/out`,
].flatMap((mount) => ['--volume', mount]);

await $`docker run --rm --platform linux/amd64 --cpus=1 --memory=1600m --memory-swap=1600m ${mounts} ${inputs.image} bash /recipe/build.sh`;
await runHermesCheck(directory, outputs);

console.log('Verified Hermes in', directory);
