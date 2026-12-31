import { startWorkshop } from '@vers/workshop-cli';
import { readLiveGame } from '@vers/workshop-cli/read-live-game';
import { startPage } from './start-page';

const DEFAULT_PORT = 43_170;

const workshop = await startWorkshop({
  folder: process.env['WORKSHOP_FOLDER'],
  liveGame: readLiveGame(process.env),
});

const page = await startPage({
  ...workshop,
  port: Number(process.env['WORKSHOP_PORT'] ?? DEFAULT_PORT),
});

process.stdout.write(`The workshop is open at ${page.url}. Stop it with Ctrl+C.\n`);
