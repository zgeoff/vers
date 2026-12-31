import { Tabs } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { ScreenPanel } from '../layout/screen-panel';
import { useSatellite } from '../rendering';
import { AvatarViewer } from './avatar-viewer';

interface AvatarPanelProps {
  readonly heading: ReactNode;
  readonly placeholder?: boolean;
  readonly progression: ReactNode;
}

const container = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '5',
  marginX: 'auto',
  maxWidth: 'contentMax',
  padding: '6',
  width: 'full',
});

export function AvatarPanel(props: Readonly<AvatarPanelProps>) {
  useSatellite('avatar-viewer', <AvatarViewer placeholder={props.placeholder ?? false} />);

  return (
    <main className={container}>
      {props.heading}
      <Tabs
        items={[
          { content: <SheetTab progression={props.progression} />, label: 'Sheet', value: 'sheet' },
          { content: <PassiveTreeTab />, label: 'Passive Tree', value: 'passive-tree' },
        ]}
      />
    </main>
  );
}

const threeColumns = css({
  display: 'grid',
  gap: '4',
  gridTemplateColumns: 'repeat(3, 1fr)',
});

const column = css({ display: 'flex', flexDirection: 'column', gap: '4' });

function SheetTab(props: Readonly<{ progression: ReactNode }>) {
  return (
    <div className={threeColumns}>
      <div className={column}>
        <ScreenPanel label="Equipment — paperdoll & slots" />
        <ScreenPanel label="Resources — life / barrier / aether" />
        <ScreenPanel label="Experience">{props.progression}</ScreenPanel>
      </div>
      <ScreenPanel label="Stats — offence / defence" />
      <div className={column}>
        <ScreenPanel label="Azimuth — melee↔ranged · light↔heavy · innate↔altered" />
        <ScreenPanel label="Abilities — skills & support" />
      </div>
    </div>
  );
}

const twoColumns = css({ display: 'grid', gap: '4', gridTemplateColumns: 'repeat(2, 1fr)' });

function PassiveTreeTab() {
  return (
    <>
      <ScreenPanel label="Passive tree — node canvas" />
      <div className={twoColumns}>
        <ScreenPanel label="Cluster" />
        <ScreenPanel label="Keystone" />
      </div>
    </>
  );
}
