import { expect, mock, test } from 'bun:test';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RunOutcomePanel } from './run-outcome-panel';

test('it lists each reward with its affixes', () => {
  const rendered = render(
    <RunOutcomePanel
      onBackToMap={() => {}}
      outcome={{
        kind: 'cleared',
        rewards: {
          items: [{ affixes: [{ id: 'life', text: 'life +12' }], id: 'sword', name: 'rare sword' }],
          kind: 'read',
        },
        xp: 240,
      }}
    />,
  );

  expect(rendered.getByRole('heading', { name: 'Encounter cleared' })).toBeVisible();
  expect(rendered.getByText('+240 XP')).toBeVisible();
  expect(rendered.getByRole('listitem')).toHaveTextContent('rare swordlife +12');
});

test('it holds the retry while one is pending', async () => {
  const user = userEvent.setup();
  const onRetry = mock(() => {});

  const rendered = render(
    <RunOutcomePanel
      isRetryPending
      onBackToMap={() => {}}
      onRetry={onRetry}
      outcome={{ kind: 'refused' }}
    />,
  );

  await user.click(rendered.getByRole('button', { name: 'Retry' }));

  expect(onRetry).not.toHaveBeenCalled();
});

test('it shows the XP that a defeat cost', () => {
  const rendered = render(
    <RunOutcomePanel
      onBackToMap={() => {}}
      outcome={{ kind: 'fell', rewards: { kind: 'unsent' }, xp: -12 }}
    />,
  );

  expect(rendered.getByText('-12 XP')).toBeVisible();
});
