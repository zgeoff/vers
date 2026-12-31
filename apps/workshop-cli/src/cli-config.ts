import { contract } from '@vers/workshop';
import type { Estimate } from '@vers/workshop';
import type { CLIConfig } from '@zgeoff/orpc-cli';

const flags = { content: { fromFile: true } } as const;

export const cliConfig = {
  name: 'workshop',
  contract,
  overrides: {
    'fight.play': {
      flags,
      human: (answer) =>
        formatTable([
          ['Figure', 'Estimate ± margin'],
          ...Object.entries(answer.figures).flatMap(([name, value]) =>
            Array.isArray(value)
              ? value.map((line) => [`${line.by} / ${line.from}`, formatEstimate(line.points)])
              : [[name, formatEstimate(value)]],
          ),
          ['Ends', JSON.stringify(answer.ends)],
          ['Explain', JSON.stringify(answer.lookAt)],
        ]),
    },
    'fight.compare': {
      flags: { ...flags, secondContent: { fromFile: true } },
      human: (answer) =>
        formatTable([
          ['Figure', 'Change ± margin', 'Verdict'],
          ...answer.changes.map((change) => [
            change.figure,
            formatEstimate(change.difference),
            change.verdict,
          ]),
          ['Both won', String(answer.bothWon)],
          ['Only first', JSON.stringify(answer.onlyFirstWon)],
          ['Only second', JSON.stringify(answer.onlySecondWon)],
        ]),
    },
    'fight.explain': {
      flags,
      human: (answer) =>
        formatTable([
          ['End', answer.end, `${answer.seconds} s`],
          ['Life left', String(answer.lifeLeft)],
          ['Arrivals', JSON.stringify(answer.arrivals)],
          ['Damage', JSON.stringify(answer.damage)],
          ['Seconds', 'Moment', `${answer.momentsLeftOut} earlier moments omitted`],
          ...answer.moments.map((moment) => {
            const { atSeconds, kind, ...details } = moment;

            return [String(atSeconds), kind, JSON.stringify(details)];
          }),
        ]),
    },
  },
} satisfies CLIConfig<typeof contract>;

function formatTable(rows: Array<Array<string>>) {
  const widths: Array<number> = [];

  for (const row of rows) {
    row.forEach((cell, index) => {
      widths[index] = Math.max(widths[index] ?? 0, cell.length);
    });
  }

  return rows
    .map((row) =>
      row
        .map((column, index) => column.padEnd(widths[index] ?? 0))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

function formatEstimate(estimate: Estimate) {
  return estimate.value === null
    ? estimate.reason
    : `${estimate.value.toFixed(3)} ± ${estimate.margin.toFixed(3)}`;
}
