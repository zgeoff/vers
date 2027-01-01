import { Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { match } from 'ts-pattern';
import { ItemEntry } from '../items';
import type { RunRewards } from './types';

const rewardList = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
});

interface FightRewardsProps {
  // what a fight that gave nothing says
  readonly emptyText: string;
  readonly rewards: RunRewards;
}

export function FightRewards(props: Readonly<FightRewardsProps>) {
  return match(props.rewards)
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
        <Text>{props.emptyText}</Text>
      ) : (
        <ul className={rewardList}>
          {read.items.map((item) => (
            <li key={item.id}>
              <ItemEntry item={item} />
            </li>
          ))}
        </ul>
      ),
    )
    .exhaustive();
}
