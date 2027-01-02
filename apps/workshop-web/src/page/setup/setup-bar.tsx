import { Button } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { control } from '../common/control';
import { Labelled } from '../common/labelled';
import { NumberInput } from '../common/number-input';
import { Panel } from '../common/panel';
import { Problems } from '../common/problems';
import { Select } from '../common/select';
import { buildStartRange } from '../range/build-start-range';
import { setRange, setSetup, useWorkshopStore } from '../state';
import type { FightSetup } from './use-fight-setup';
import { WornFields } from './worn-fields';

const row = css({ alignItems: 'end', display: 'flex', flexWrap: 'wrap', gap: '4' });
const fightCounts = [100, 1000, 5000, 10_000];

interface Props {
  readonly fight: FightSetup;
}

export function SetupBar(props: Props) {
  const setup = useWorkshopStore((state) => state.setup);
  const shown = props.fight.shown;
  const input = props.fight.input;

  return (
    <Panel title="The fight">
      <Problems error={props.fight.error} />
      <div className={row}>
        <Labelled label="Enemies">
          <Select
            label="Enemies"
            onChange={(pool) => {
              setSetup({ pool });
            }}
            options={(shown?.pools ?? []).map((pool) => ({ value: pool.id, label: pool.id }))}
            value={input?.pool ?? ''}
          />
        </Labelled>
        <Labelled label="Activity">
          <Select
            label="Activity"
            onChange={(activity) => {
              setSetup({ activity, stage: 1 });
            }}
            options={(shown?.activities ?? []).map((id) => ({ value: id, label: id }))}
            value={input?.activity ?? ''}
          />
        </Labelled>
        <Labelled label="Stage">
          <NumberInput
            label="Stage"
            min={1}
            onChange={(stage) => {
              setSetup({ stage });
            }}
            value={setup.stage}
          />
        </Labelled>
        <Labelled label="Difficulty, 1 to 100">
          <NumberInput
            label="Difficulty"
            max={100}
            min={1}
            onChange={(difficulty) => {
              setSetup({ difficulty });
            }}
            value={setup.difficulty}
          />
        </Labelled>
        <Labelled label="Avatar level">
          <div className={css({ display: 'flex', gap: '2' })}>
            <NumberInput
              label="Avatar level"
              min={1}
              onChange={(level) => {
                setSetup({ level });
              }}
              value={setup.level}
            />
            <Button
              aria-label="Try a range of avatar levels"
              onClick={() => {
                const range = buildStartRange('build.level', setup.level);

                setRange({ ...range, from: Math.max(1, range.from) });
              }}
              size="sm"
              type="button"
            >
              Range
            </Button>
          </div>
        </Labelled>
        <Labelled label="Fights">
          <Select
            label="Fights"
            onChange={(fights) => {
              setSetup({ fights: Number(fights) });
            }}
            options={fightCounts.map((count) => ({
              value: String(count),
              label: count.toLocaleString('en'),
            }))}
            value={String(setup.fights)}
          />
        </Labelled>
        <Labelled label="Luck">
          <input
            aria-label="Luck"
            className={`${control} ${css({ width: '24' })}`}
            onChange={(event) => {
              setSetup({ seed: event.currentTarget.value });
            }}
            title="The same text plays the same fights again"
            value={setup.seed}
          />
        </Labelled>
      </div>
      {shown && input && <WornFields slots={shown.slots} worn={input.build.worn} />}
    </Panel>
  );
}
