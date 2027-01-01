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
        ending: 'Every wave is down',
        rewards: {
          items: [{ id: 'sword', name: 'rare sword', lines: [{ id: 'life', text: 'life +12' }] }],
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
      outcome={{ kind: 'fell', ending: null, rewards: { kind: 'unsent' }, xp: -12 }}
    />,
  );

  expect(rendered.getByText('-12 XP')).toBeVisible();
});

test.each([
  ['cleared', 'Encounter cleared', 'You held out for 60 s. The node is clear.'],
  ['fell', 'Your avatar fell', '12 s left. The run ended before the node was clear.'],
  ['stopped', 'The fight ran too long', '12 s left. It was stopped before the node was clear.'],
] as const)('it says how a fight that %s ended, in its own words', (kind, heading, text) => {
  const ending = kind === 'cleared' ? 'You held out for 60 s' : '12 s left';

  const rendered = render(
    <RunOutcomePanel
      onBackToMap={() => {}}
      outcome={{ kind, ending, rewards: { kind: 'unsent' }, xp: null }}
    />,
  );

  expect(rendered.getByRole('heading', { level: 2 })).toHaveTextContent(heading);
  expect(rendered.getByText(text)).toBeVisible();
});
