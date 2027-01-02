import { availableParallelism } from 'node:os';

const total = Number(process.argv[2]);
const parallel = availableParallelism() * 2;

const counts = new Map<string, number>();

const times: Array<number> = [];
let left = total;
let failed = 0;
let refused = 0;

async function runOne() {
  const file = 'situations/holds/wait-for-faults.test.ts';
  const command = ['bun', 'test', '--timeout', '60000', file, '-t', 'fifth lost'];
  const begun = performance.now();
  const child = Bun.spawn(command, { stdout: 'ignore', stderr: 'pipe' });

  const [output] = await Promise.all([new Response(child.stderr).text(), child.exited]);

  const probes = output.match(/^PROBE .*$/gmu) ?? [];

  times.push(Math.round(performance.now() - begun));

  refused += probes.length > 0 ? 1 : 0;

  for (const line of probes) {
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }

  if (child.exitCode !== 0) {
    failed++;

    const faults = output.match(/^.*(?:refused|timed out|error:).*$/gmu) ?? [];

    console.log(`FAILED ${faults.slice(0, 3).join(' | ')}`);
  }
}

await Promise.all(
  Array.from({ length: parallel }, async () => {
    while (left > 0) {
      left--;

      await runOne();
    }
  }),
);

for (const [line, count] of counts) {
  console.log(`${count} x ${line}`);
}

const sorted = times.toSorted((first, second) => first - second);

console.log(
  `RESULT runs ${total} parallel ${parallel} failed ${failed} refused ${refused} median ${sorted[Math.floor(total / 2)]} slowest ${sorted.at(-1)}`,
);
