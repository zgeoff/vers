import { Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { match } from 'ts-pattern';
import { FightRewards } from './fight-rewards';
import { formatXP } from './format-xp';
import type { FightOutcome } from './types';

const panel = css({
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: '[13px]',
  borderWidth: '[1px]',
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  padding: '4',
});

const result = css({
  alignItems: 'baseline',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '3',
});

interface LastFightPanelProps {
  readonly outcome: FightOutcome;
}

// what the fight before this one gave, which stays up while the next one goes on
export function LastFightPanel(props: Readonly<LastFightPanelProps>) {
  const outcome = props.outcome;

  return (
    <section aria-label="Last fight" className={panel}>
      <Heading level={2}>Last fight</Heading>
      <div className={result}>
        <Text>
          {match(outcome.kind)
            .with('cleared', () => 'Encounter cleared')
            .with('fell', () => 'Your avatar fell')
            .with('stopped', () => 'The fight ran too long and was stopped')
            .exhaustive()}
        </Text>
        {outcome.ending !== null && <Text>{outcome.ending}</Text>}
        {outcome.xp !== null && <Text bold>{formatXP(outcome.xp)}</Text>}
      </div>
      <FightRewards emptyText="No drops this time." rewards={outcome.rewards} />
    </section>
  );
}
