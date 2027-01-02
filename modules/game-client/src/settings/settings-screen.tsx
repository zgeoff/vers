import { Tabs } from '@vers/design-system';
import type { ReactNode } from 'react';
import { ScreenLayout } from '../layout/screen-layout';
import { ScreenPanel } from '../layout/screen-panel';

interface SettingsScreenProps {
  // null for a player who plays with no account
  readonly account: ReactNode;
  readonly offline?: ReactNode;
}

export function SettingsScreen(props: Readonly<SettingsScreenProps>) {
  return (
    <ScreenLayout title="Settings">
      <Tabs
        items={[
          ...(props.account === null
            ? []
            : [{ content: props.account, label: 'Account', value: 'account' }]),
          { content: <GameTab offline={props.offline} />, label: 'Game', value: 'game' },
          { content: <AudioTab />, label: 'Audio', value: 'audio' },
          { content: <InterfaceTab />, label: 'Interface', value: 'interface' },
        ]}
      />
    </ScreenLayout>
  );
}

function GameTab(props: Readonly<Pick<SettingsScreenProps, 'offline'>>) {
  return (
    <>
      <ScreenPanel label="Automation — auto-engage / auto-loot" />
      <ScreenPanel label="Offline progress">{props.offline}</ScreenPanel>
      <ScreenPanel label="Confirmations — sell / dismantle" />
    </>
  );
}

function AudioTab() {
  return (
    <>
      <ScreenPanel label="Master volume" />
      <ScreenPanel label="Music" />
      <ScreenPanel label="Effects" />
    </>
  );
}

function InterfaceTab() {
  return (
    <>
      <ScreenPanel label="Theme · damage numbers · tooltips" />
      <ScreenPanel label="Language" />
      <ScreenPanel label="Notifications" />
    </>
  );
}
