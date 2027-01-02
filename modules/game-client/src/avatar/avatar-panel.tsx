import { Tabs } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { ScreenPanel } from '../layout/screen-panel';
import { useSatellite } from '../rendering';
import { AvatarViewer } from './avatar-viewer';

interface SheetProps {
  readonly progression: ReactNode;
  readonly equipment: ReactNode;
  readonly skills: ReactNode;
  readonly stats: ReactNode;
}

interface AvatarPanelProps extends SheetProps {
  readonly heading: ReactNode;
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
  const { heading, ...sheet } = props;

  useSatellite('avatar-viewer', <AvatarViewer />);

  return (
    <main className={container}>
      {heading}
      <Tabs
        items={[
          { content: <SheetTab {...sheet} />, label: 'Sheet', value: 'sheet' },
          { content: <PassiveTreeTab />, label: 'Passive Tree', value: 'passive-tree' },
        ]}
      />
    </main>
  );
}

const threeColumns = css({
  display: 'grid',
  gap: '4',
  gridTemplateColumns: { base: '1fr', lg: 'repeat(3, 1fr)' },
});

const column = css({ display: 'flex', flexDirection: 'column', gap: '4', minWidth: '0' });

function SheetTab(props: Readonly<SheetProps>) {
  return (
    <div className={threeColumns}>
      <div className={column}>
        <ScreenPanel label="Equipment">{props.equipment}</ScreenPanel>
        <ScreenPanel label="Experience">{props.progression}</ScreenPanel>
      </div>
      <div className={column}>
        <ScreenPanel label="Stats">{props.stats}</ScreenPanel>
      </div>
      <div className={column}>
        <ScreenPanel label="Skills">{props.skills}</ScreenPanel>
        <ScreenPanel label="Azimuth — melee↔ranged · light↔heavy · innate↔altered" />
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
