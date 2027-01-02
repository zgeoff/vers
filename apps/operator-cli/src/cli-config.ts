import { operatorContract } from '@vers/game-contract/operator';
import type { CLIConfig } from '@zgeoff/orpc-cli';

export const cliConfig = {
  name: 'operator',
  contract: operatorContract,
  overrides: {
    'fights.rankLeavers': {
      human: (answer) =>
        [
          formatTable([
            ['Avatar', 'Abandoned', 'All avatars', 'Fights'],
            ...answer.avatars.map((avatar) => [
              avatar.avatarID,
              formatShare(avatar.share),
              formatShareOfAll(answer.shareOfAll),
              String(avatar.fights),
            ]),
          ]),
          `Every avatar, those left out too: ${formatShareOfAll(answer.shareOfAll)}`,
          `Left out, with under 50 fights: ${answer.leftOut}`,
        ].join('\n'),
    },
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

function formatShare(share: number) {
  return `${(share * 100).toFixed(1)}%`;
}

function formatShareOfAll(share: number | null) {
  return share === null ? 'no fights yet' : formatShare(share);
}

interface Difference {
  readonly path: string;
  readonly proved: unknown;
  readonly sent: unknown;
}

function formatDifference(row: Difference) {
  return `${row.path} proved ${JSON.stringify(row.proved)}, sent ${JSON.stringify(row.sent)}`;
}
