import { contract } from '@vers/workshop-contract';
import type { CheckAnswer, Estimate } from '@vers/workshop-contract';
import type { CLIConfig } from '@zgeoff/orpc-cli';
import { pageCommand } from './page-command';

const flags = { content: { fromFile: true } } as const;

export const cliConfig = {
  name: 'workshop',
  contract,
  extra: { page: pageCommand },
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
    'fight.sweep': {
      flags,
      human: (answer) =>
        formatTable([
          ['Value', 'Won %', 'Seconds to win', 'Life left %', 'XP an hour', 'Drops an hour'],
          ...answer.points.map((point) => [
            String(point.value),
            formatEstimate(point.figures.wonPercent),
            formatEstimate(point.figures.secondsToWin),
            formatEstimate(point.figures.lifeLeftPercent),
            formatEstimate(point.figures.xpPerHour),
            formatEstimate(point.figures.dropsPerHour),
          ]),
        ]),
    },
    'draft.list': {
      human: (drafts) =>
        formatTable([
          ['Draft', 'Saved'],
          ...drafts.map((draft) => [draft.name, new Date(draft.savedAtMs).toISOString()]),
        ]),
    },
    'draft.save': { flags },
    'content.show': {
      flags,
      human: (answer) =>
        formatTable([
          ['Pool', 'Enemy', 'Weight', 'Also in'],
          ...answer.pools.flatMap((pool) =>
            pool.enemies.map((entry) => [
              pool.id,
              entry.enemy.id,
              String(entry.weight),
              entry.alsoIn.join(', '),
            ]),
          ),
          ['Activities', answer.activities.join(', ')],
          ['Slot', 'Item', 'Affixes that fit'],
          ...answer.slots.flatMap((slot) =>
            slot.items.length === 0
              ? [[slot.id, 'none']]
              : slot.items.map((item) => [
                  slot.id,
                  item.name,
                  item.affixes.map((affix) => affix.name).join(', '),
                ]),
          ),
        ]),
    },
    'content.check': {
      flags,
      human: (answer) =>
        formatTable([
          ['Place', 'Won % live', 'Won % checked', 'Change'],
          ...answer.places.map((place) => [
            formatPlace(place.where),
            place.live ? formatEstimate(place.live.wonPercent) : 'none',
            place.checked ? formatEstimate(place.checked.wonPercent) : 'none',
            place.wonChange ? formatEstimate(place.wonChange) : 'none',
          ]),
          ...answer.failures.map((failure) => [
            'Failure',
            failure.where ? formatPlace(failure.where) : 'the whole content',
            failure.reason,
          ]),
          ['Game', answer.game],
          ['Rules', answer.isLive ? 'players have these' : 'not released yet'],
        ]),
    },
    'content.publish': { flags },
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

type Place = CheckAnswer['places'][number]['where'];

function formatPlace(place: Place) {
  return `${place.activity} ${place.stage} / ${place.pool} / ${place.difficulty}`;
}
