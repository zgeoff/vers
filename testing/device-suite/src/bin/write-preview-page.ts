import { resolve } from 'node:path';
import { writePlayPage } from '../play-page/write-play-page';

await writePlayPage(resolve('preview/dist/play'), {});
