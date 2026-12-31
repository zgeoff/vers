import type { contract } from '@vers/workshop-contract';
import type { ExtraCommand } from '@zgeoff/orpc-cli';
import { startPageApp } from './start-page-app';

export const pageCommand: ExtraCommand<typeof contract> = {
  description:
    'Builds and serves the page for tuning by hand, prints its address, and runs until Ctrl+C. ' +
    'It opens the same drafts, and publishes to the same game, as these commands. ' +
    'WORKSHOP_PORT moves it from port 43170.',
  args: {},
  run: async () => {
    const page = startPageApp();

    const code = await page.exited;

    return code === 0
      ? { kind: 'ok', output: { stopped: true } }
      : {
          kind: 'unavailable',
          message: `The page stopped with code ${code}. Its output says why.`,
        };
  },
};
