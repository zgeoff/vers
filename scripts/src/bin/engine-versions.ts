import { define } from 'gunshi';
import { runContentCoverageCheck } from '../engine-versions/run-content-coverage-check';
import { runEngineRegistration } from '../engine-versions/run-engine-registration';
import { runSweepReplay } from '../engine-versions/run-sweep-replay';
import { runCommandLine } from '../utils/run-command-line';

const checkCommand = define({
  name: 'check',
  description: "assert that the original game's active engine covers its published content",
  run: async () => {
    await runContentCoverageCheck();
  },
});

const registerCommand = define({
  name: 'register',
  description: "register this commit's engine with the original game, and give it a provider app",
  run: async () => {
    await runEngineRegistration();
  },
});

const sweepCommand = define({
  name: 'sweep',
  description:
    'tombstone expired sim versions, destroy their provider apps, and unpark newly-registered activities',
  run: async () => {
    await runSweepReplay();
  },
});

const entry = define({
  name: 'engine-versions',
  description: "Keep the original game's engine versions in its database",
});

const ran = await runCommandLine(process.argv.slice(2), entry, {
  output: console,
  subCommands: { check: checkCommand, register: registerCommand, sweep: sweepCommand },
});

if (!ran) {
  process.exitCode = 1;
}

// a library's leftover child process or socket keeps Bun alive after the command ends
process.exit();
