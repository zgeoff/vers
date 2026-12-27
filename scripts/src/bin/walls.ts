import { runWalls } from '../walls/run-walls';

process.exitCode = await runWalls(process.argv.slice(2));
