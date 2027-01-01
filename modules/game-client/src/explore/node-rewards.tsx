import { Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';

interface NodeRewardsProps {
  readonly hasFailed: boolean;

  // what is still on its way, in words, or null for nothing
  readonly pending: string | null;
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
      {props.pending !== null && (
        <Text data-testid="activity-rewards-pending">{props.pending}</Text>
      )}
      {props.hasFailed && <Text>Rewards could not be loaded.</Text>}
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
