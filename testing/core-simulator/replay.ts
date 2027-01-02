import { runSchema } from './create-world.ts';
import { playRun } from './play-run.ts';

const input: unknown = await Bun.stdin.json();
const played = await playRun(runSchema.parse(input));

console.log(JSON.stringify(played));
