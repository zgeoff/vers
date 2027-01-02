import { resolve } from 'node:path';
import { readImage } from '../rules/read-image';

const image = await readImage();

await Bun.write(
  resolve(import.meta.dir, '../../../services/game/tmp/image.ts'),
  `export const image = ${JSON.stringify(image)} as const;\n`,
);
