import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { LastFightPanel } from './last-fight-panel';

test.each([
  ['cleared', 'Encounter cleared', 'You held out for 60 s'],
  ['fell', 'Your avatar fell', '12 s left'],
  ['stopped', 'The fight ran too long and was stopped', '12 s left'],
] as const)('it says how a last fight that %s ended, in its own words', (kind, text, ending) => {
  const rendered = render(
    <LastFightPanel outcome={{ kind, ending, rewards: { kind: 'unsent' }, xp: null }} />,
  );

  expect(rendered.getByText(text)).toBeVisible();
  expect(rendered.getByText(ending)).toBeVisible();
});
