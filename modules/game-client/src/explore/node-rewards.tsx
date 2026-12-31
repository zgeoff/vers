import { Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';

interface NodeRewardsProps {
  readonly pendingCount: number;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly affixes: ReadonlyArray<{ readonly id: string; readonly text: string }>;
  }>;
}

const panelStyles = css({
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderWidth: '[1px]',
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  padding: '4',
});

const listStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
});

const itemStyles = css({
  backgroundColor: 'bg.panelElevated',
  padding: '2',
});

export function NodeRewards(props: NodeRewardsProps) {
  return (
    <section className={panelStyles} data-testid="activity-rewards-panel">
      <Heading level={3}>Rewards</Heading>
      {props.pendingCount > 0 && (
        <Text data-testid="activity-rewards-pending">
          {formatPendingRewardsStatus(props.pendingCount)}
        </Text>
      )}
      <ul className={listStyles}>
        {props.items.map((item) => (
          <li className={itemStyles} key={item.id}>
            <Text>{item.name}</Text>
            {item.affixes.map((affix) => (
              <Text key={affix.id}>{affix.text}</Text>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

function formatPendingRewardsStatus(pendingCount: number): string {
  const noun = pendingCount === 1 ? 'reward' : 'rewards';

  return `Catching up… ${pendingCount} ${noun} pending.`;
}
