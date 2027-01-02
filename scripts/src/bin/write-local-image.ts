import { resolve } from 'node:path';
import { readImage } from '../rules/read-image';

const built = await readImage();

// the local game trusts the build that recorded the chains, so the browser never downloads them
const image = {
  rulesFile: { ...built.rulesFile, results: { ...built.rulesFile.results, chains: [] } },
  content: built.content,
};

await Bun.write(
  resolve(import.meta.dir, '../../../modules/local-game/tmp/image.ts'),
  `export const image = ${JSON.stringify(image)} as const;\n`,
);
