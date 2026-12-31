import { Button, Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { match } from 'ts-pattern';

const panel = css({
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: '[13px]',
  borderWidth: '[1px]',
  display: 'flex',
  flexDirection: 'column',
  gap: '3',
  maxWidth: '[640px]',
  padding: '4',
});

interface Reward {
  readonly id: string;
  readonly name: string;
  readonly affixes: ReadonlyArray<{ readonly id: string; readonly text: string }>;
}

type RunRewards =
  | { readonly kind: 'reading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'lost' | 'stored' | 'unsent' }
  | { readonly kind: 'read'; readonly items: ReadonlyArray<Reward> };

interface RunOutcomePanelProps {
  readonly isRetryPending?: boolean;
  readonly onBackToMap: () => void;
  readonly onRetry?: () => void;
  readonly outcome:
    | { readonly kind: 'refused' }
    | {
        readonly kind: 'cleared' | 'fell';

        // null until it is known
        readonly xp: number | null;
        readonly rewards: RunRewards;
      };
}

export function RunOutcomePanel(props: Readonly<RunOutcomePanelProps>) {
  if (props.outcome.kind === 'refused') {
    return (
      <section className={panel} data-testid="run-outcome-panel">
        <Heading level={2}>Run could not be saved</Heading>
        <Text>
          The server refused this run’s starting state, so its progress was not kept. Start again
          from the map.
        </Text>
        {renderActions(props)}
      </section>
    );
  }

  const isCleared = props.outcome.kind === 'cleared';

  return (
    <section className={panel} data-testid="run-outcome-panel">
      <Heading level={2}>{isCleared ? 'Encounter cleared' : 'Your avatar fell'}</Heading>
      <Text>
        {isCleared
          ? 'Every wave is down and the node is clear.'
          : 'The run ended before the node was clear.'}
      </Text>
      {props.outcome.xp !== null && <Text bold>{formatXP(props.outcome.xp)}</Text>}
      <Heading level={3}>Rewards</Heading>
      {renderRewards(props.outcome.rewards)}
      {renderActions(props)}
    </section>
  );
}

const actions = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '3',
});

function renderActions(props: Readonly<RunOutcomePanelProps>) {
  return (
    <div className={actions}>
      {props.onRetry === undefined ? null : (
        <Button disabled={props.isRetryPending === true} onClick={props.onRetry} type="button">
          Retry
        </Button>
      )}
      <Button onClick={props.onBackToMap} type="button" variant="secondary">
        Back to map
      </Button>
    </div>
  );
}

// a defeat can cost more than the kills gave
function formatXP(xp: number) {
  return xp < 0 ? `${xp} XP` : `+${xp} XP`;
}

const rewardList = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
});

const rewardItem = css({
  backgroundColor: 'bg.panelElevated',
  padding: '2',
});

function renderRewards(rewards: RunRewards) {
  return match(rewards)
    .with({ kind: 'reading' }, () => <Text>Reading rewards…</Text>)
    .with({ kind: 'failed' }, () => <Text>Rewards could not be loaded.</Text>)
    .with({ kind: 'unsent' }, () => (
      <Text>This fight waits to be sent. Its rewards come after that.</Text>
    ))
    .with({ kind: 'stored' }, () => (
      <Text>This fight is being checked. Its rewards come after that.</Text>
    ))
    .with({ kind: 'lost' }, () => <Text>This fight was lost, so it pays nothing.</Text>)
    .with({ kind: 'read' }, (read) =>
      read.items.length === 0 ? (
        <Text>No rewards revealed yet.</Text>
      ) : (
        <ul className={rewardList}>
          {read.items.map((item) => (
            <li className={rewardItem} key={item.id}>
              <Text>{item.name}</Text>
              {item.affixes.map((affix) => (
                <Text key={affix.id}>{affix.text}</Text>
              ))}
            </li>
          ))}
        </ul>
      ),
    )
    .exhaustive();
}
