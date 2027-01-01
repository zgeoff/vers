import { operatorContract } from '@vers/game-contract/operator';
import type { CLIConfig } from '@zgeoff/orpc-cli';

export const cliConfig = {
  name: 'operator',
  contract: operatorContract,
  overrides: {
    'holds.list': {
      human: (answer) =>
        formatTable([
          ['Avatar', 'Version', 'Others on it', 'Held since', 'Waiting', 'Entry', 'Differs'],
          ...answer.holds.map((hold) => [
            hold.avatarID,
            String(hold.version),
            String(hold.othersOnVersion),
            new Date(hold.heldSinceMs).toISOString(),
            String(hold.waitingEntries),
            hold.entryKind,
            hold.differences.map((row) => formatDifference(row)).join('; '),
          ]),
        ]),
    },
    'holds.retry': {
      human: (answer) => `Checking again: ${answer.retried.join(', ')}`,
    },
  },
} satisfies CLIConfig<typeof operatorContract>;

// A player's device picks some of these words, so no cell may steer the terminal that shows it.
function formatTable(cells: ReadonlyArray<ReadonlyArray<string>>) {
  const rows = cells.map((row) => row.map((cell) => cell.replaceAll(/\p{C}/gu, '?')));

  const widths = rows[0]?.map((_, column) =>
    Math.max(...rows.map((row) => row[column]?.length ?? 0)),
  );

  return rows
    .map((row) =>
      row
        .map((cell, column) => cell.padEnd(widths?.[column] ?? 0))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

interface Difference {
  readonly path: string;
  readonly proved: unknown;
  readonly sent: unknown;
}

function formatDifference(row: Difference) {
  return `${row.path} proved ${JSON.stringify(row.proved)}, sent ${JSON.stringify(row.sent)}`;
}
