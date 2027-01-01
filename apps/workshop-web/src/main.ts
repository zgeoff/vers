import { parseArgs } from 'node:util';
import { startApp } from './start-app';
import { startPage } from './start-page';

const DEFAULT_PORT = 43_170;
const flags = parseArgs({ options: { live: { type: 'boolean' } } }).values;

const workshop = await startApp({
  folder: process.env['WORKSHOP_FOLDER'],
  isLive: flags.live,
});

const page = await startPage({
  ...workshop,
  port: Number(process.env['WORKSHOP_PORT'] ?? DEFAULT_PORT),
});

process.stdout.write(
  `The workshop is open at ${page.url}${flags.live === true ? ' on the live game' : ''}. Stop it with Ctrl+C.\n`,
);
