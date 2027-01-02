import { join } from 'node:path';
import { readExamples } from './read-examples';

export const EXAMPLES = await readExamples(join(import.meta.dir, '../../../../modules'));
