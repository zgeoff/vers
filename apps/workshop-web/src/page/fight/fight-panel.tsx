import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';
import { Button } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { CompareAnswer, Content } from '@vers/workshop-contract';
import { api } from '../api';
import { Labelled } from '../common/labelled';
import { Note } from '../common/note';
import { NumberInput } from '../common/number-input';
import { Panel } from '../common/panel';
import { Problems } from '../common/problems';
import { Select } from '../common/select';
import type { FightSetup } from '../setup/use-fight-setup';
import { setWatchedFight, useWorkshopStore } from '../state';
import { FightLinks } from './fight-links';
import { FightStage } from './fight-stage';

const row = css({ alignItems: 'end', display: 'flex', flexWrap: 'wrap', gap: '4' });

const sides = [
  { value: 'draft', label: 'Draft' },
  { value: 'live', label: 'Live' },
];

interface Props {
  readonly content: Content;
  readonly live: Content;
  readonly fight: FightSetup;
  readonly compared: CompareAnswer | undefined;
}

export function FightPanel(props: Props) {
  const watched = useWorkshopStore((state) => state.watchedFight);
  const input = props.fight.input;

  const explained = useQuery(
    api.fight.explain.queryOptions({
      input:
        watched && input
          ? {
              ...input,
              content: watched.side === 'live' ? props.live : props.content,
              fight: watched.fight,
              moments: 10_000,
            }
          : skipToken,
      placeholderData: keepPreviousData,
    }),
  );

  return (
    <Panel
      actions={
        <Button
          disabled={!input}
          onClick={() => {
            const next = watched ? null : ({ side: 'draft', fight: 0 } as const);

            setWatchedFight(next);
          }}
          size="sm"
          type="button"
        >
          {watched ? 'Close' : 'Watch a fight'}
        </Button>
      }
      title="Watch one fight"
    >
      {props.compared && (
        <div>
          <FightLinks
            label="Fights that only the live numbers win:"
            side="draft"
            wins={props.compared.onlyFirstWon}
          />
          <FightLinks
            label="Fights that only the draft wins:"
            side="draft"
            wins={props.compared.onlySecondWon}
          />
        </div>
      )}
      {!watched && <Note>Play any of the fights above moment by moment.</Note>}
      {watched && (
        <>
          <div className={row}>
            <Labelled label="Fight">
              <NumberInput
                label="Fight number"
                min={0}
                onChange={(fight) => {
                  setWatchedFight({ ...watched, fight });
                }}
                value={watched.fight}
              />
            </Labelled>
            <Labelled label="Numbers">
              <Select
                label="Numbers to fight with"
                onChange={(side) => {
                  setWatchedFight({ ...watched, side: side === 'live' ? 'live' : 'draft' });
                }}
                options={sides}
                value={watched.side}
              />
            </Labelled>
            <Button
              onClick={() => {
                setWatchedFight({ ...watched, fight: watched.fight + 1 });
              }}
              size="sm"
              type="button"
            >
              Next fight
            </Button>
          </div>
          <Problems error={explained.error} />
          {explained.data && !explained.error && (
            <FightStage key={explained.dataUpdatedAt} answer={explained.data} />
          )}
        </>
      )}
    </Panel>
  );
}
