import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';
import { Engagement } from '../../shared/engagement';
import type { FightFrame } from './fight-view';
import { FightView } from './fight-view';

export type Progress = 'ready' | 'running' | 'paused' | 'unsent' | 'stored' | 'paid' | 'lost';

const labels = {
  ready: 'Ready to enter the woods.',
  running: 'Fighting in the woods',
  paused: 'Fight paused. The result could not be saved.',
  unsent: 'Saved on this device. Fight unsent. Rewards pending.',
  stored: 'Fight stored. Rewards pending verification.',
  paid: 'Rewards paid',
  lost: 'Fight lost. No rewards were granted.',
};

export const ActivityContext = createContext<Readonly<{
  frame: FightFrame | undefined;
  state: Progress;
  children: ReactNode;
  xp: number;
  items: number;
  gold: number;
}> | null>(null);

export function Activity() {
  const props = useContext(ActivityContext);

  if (!props) {
    throw new Error('Missing Activity host');
  }

  return (
    <Engagement>
      {props.frame && <FightView frame={props.frame} />}
      <output data-testid="progress">{labels[props.state]}</output>
      {props.state === 'paid' && <Rewards xp={props.xp} items={props.items} gold={props.gold} />}
      {props.children}
    </Engagement>
  );
}

function Rewards(props: Readonly<{ xp: number; items: number; gold: number }>) {
  return (
    <output data-testid="ledger">
      {props.xp} XP, {props.items} {props.items === 1 ? 'item' : 'items'}, {props.gold} gold
    </output>
  );
}
