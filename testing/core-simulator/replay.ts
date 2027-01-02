import { playRun, runSchema } from './create-world.ts';

const input: unknown = await Bun.stdin.json();
const played = await playRun(runSchema.parse(input));

console.log(JSON.stringify(played));
