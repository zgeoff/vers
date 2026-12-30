import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config';

await Bun.write(new URL('../cli.json', import.meta.url), buildCLISnapshot(cliConfig));
