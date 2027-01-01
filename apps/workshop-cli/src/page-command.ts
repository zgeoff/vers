import type { contract } from '@vers/workshop-contract';
import type { ExtraCommand } from '@zgeoff/orpc-cli';
import { startPageApp } from './start-page-app';

export const pageCommand: ExtraCommand<typeof contract> = {
  description:
    'Builds and serves the page for tuning by hand, prints its address, and runs until Ctrl+C. ' +
    'It opens the same drafts as these commands, and publishes to the game on this computer, or to the live game with --live. ' +
    'WORKSHOP_PORT moves it from port 43170.',
  args: {
    live: {
      type: 'boolean',
      description: 'Reach the live game in place of the game on this computer',
    },
  },
  run: async (context) => {
    const page = startPageApp({ isLive: context.values['live'] === true });

    const code = await page.exited;

    return code === 0
      ? { kind: 'ok', output: { stopped: true } }
      : {
          kind: 'unavailable',
          message: `The page stopped with code ${code}. Its output says why.`,
        };
  },
};
