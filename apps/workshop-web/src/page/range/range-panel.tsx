import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';
import { Button } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { Content } from '@vers/workshop-contract';
import { collectNumbers } from '@vers/workshop/numbers';
import { Labelled } from '../common/labelled';
import { Note } from '../common/note';
import { NumberInput } from '../common/number-input';
import { Panel } from '../common/panel';
import { Problems } from '../common/problems';
import { useSettledValue } from '../common/use-settled-value';
import { collectSeries } from '../figures/collect-series';
import { formatName } from '../numbers/format-name';
import type { FightSetup } from '../setup/use-fight-setup';
import { setNumber, setRange, setSetup, useWorkshopStore } from '../state';
import { RangeChart } from './range-chart';
import { RangeTable } from './range-table';
import { runSweep } from './run-sweep';

const row = css({ alignItems: 'end', display: 'flex', flexWrap: 'wrap', gap: '4' });

const charts = css({
  display: 'grid',
  gap: '6',
  gridTemplateColumns: '[repeat(auto-fit, minmax(260px, 1fr))]',
});

const LEVEL = 'build.level';

interface Props {
  readonly content: Content;
  readonly fight: FightSetup;
}

export function RangePanel(props: Props) {
  const range = useWorkshopStore((state) => state.range);
  const level = useWorkshopStore((state) => state.setup.level);
  const settled = useSettledValue(range);
  const input = props.fight.input;

  const sweep =
    settled && input
      ? { ...input, content: props.content, fights: props.fight.fights, change: settled }
      : null;

  const swept = useQuery({
    queryKey: ['sweep', sweep],
    queryFn: sweep ? (query) => runSweep(sweep, query.signal) : skipToken,
    placeholderData: keepPreviousData,
  });

  if (!range) {
    return (
      <Panel title="Try a range">
        <Note>Press Range beside a number to see what each value of it does.</Note>
      </Panel>
    );
  }

  const name = range.path
    .split('.')
    .map((part) => formatName(part))
    .join(' › ');

  const isLevel = range.path === LEVEL;

  const current = isLevel
    ? level
    : (collectNumbers(props.content).find((entry) => entry.path === range.path)?.value ?? null);

  // an answer for another number says nothing about this one
  const isOwn =
    swept.data !== undefined &&
    JSON.stringify(swept.data.ran.input).includes(JSON.stringify(range.path));

  const points = swept.data?.points ?? [];
  const values = points.map((point) => point.value);
  const series = collectSeries(points.map((point) => point.figures));

  return (
    <Panel
      actions={
        <Button
          onClick={() => {
            setRange(null);
          }}
          size="sm"
          type="button"
        >
          Close
        </Button>
      }
      title="Try a range"
    >
      <Note>
        {name}
        {current !== null && `, now ${current.toLocaleString('en')}`}
      </Note>
      <div className={row}>
        <Labelled label="From">
          <NumberInput
            label="Range from"
            onChange={(from) => {
              setRange({ ...range, from });
            }}
            value={range.from}
          />
        </Labelled>
        <Labelled label="To">
          <NumberInput
            label="Range to"
            onChange={(to) => {
              setRange({ ...range, to });
            }}
            value={range.to}
          />
        </Labelled>
        <Labelled label="Values, 2 to 20">
          <NumberInput
            label="Values in the range"
            max={20}
            min={2}
            onChange={(steps) => {
              setRange({ ...range, steps });
            }}
            value={range.steps}
          />
        </Labelled>
      </div>
      <Problems error={swept.error} />
      {!swept.error && !isOwn && <Note>Playing the fights…</Note>}
      {!swept.error && isOwn && (
        <>
          <div aria-busy={swept.isFetching} className={charts}>
            {series.map((entry) => (
              <RangeChart key={entry.key} current={current} series={entry} values={values} />
            ))}
          </div>
          <RangeTable
            current={current}
            onUse={(value) => {
              if (isLevel) {
                setSetup({ level: value });
              } else {
                setNumber(range.path, value);
              }
            }}
            series={series}
            values={values}
          />
        </>
      )}
    </Panel>
  );
}
