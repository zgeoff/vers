import { Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { ItemEntry } from '../items';
import type { ItemWords } from '../items';

interface NodeRewardsProps {
  readonly hasFailed: boolean;

  // what is still on its way, in words, or null for nothing
  readonly pending: string | null;
  readonly items: ReadonlyArray<ItemWords>;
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
          <li key={item.id}>
            <ItemEntry item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
