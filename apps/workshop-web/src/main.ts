import { readLiveGame } from '@vers/workshop/start';
import { startApp } from './start-app';
import { startPage } from './start-page';

const DEFAULT_PORT = 43_170;

const workshop = await startApp({
  folder: process.env['WORKSHOP_FOLDER'],
  liveGame: readLiveGame(process.env),
});

const page = await startPage({
  ...workshop,
  port: Number(process.env['WORKSHOP_PORT'] ?? DEFAULT_PORT),
});

process.stdout.write(`The workshop is open at ${page.url}. Stop it with Ctrl+C.\n`);
