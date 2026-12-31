import { Tabs } from '@vers/design-system';
import { PlaceholderGrid } from '../layout/placeholder-grid';
import { ScreenLayout } from '../layout/screen-layout';
import { ScreenPanel } from '../layout/screen-panel';

export function StashPanel() {
  return (
    <ScreenLayout title="Stash">
      <Tabs
        items={[
          { content: <PlaceholderGrid count={96} />, label: 'Tab 01', value: 'tab-01' },
          { content: <PlaceholderGrid count={96} />, label: 'Tab 02', value: 'tab-02' },
          { content: <CurrencyTab />, label: 'Currency', value: 'currency' },
        ]}
      />
    </ScreenLayout>
  );
}

function CurrencyTab() {
  return (
    <>
      <ScreenPanel label="Currency">
        <PlaceholderGrid count={24} />
      </ScreenPanel>
      <ScreenPanel label="Stacks" />
    </>
  );
}
