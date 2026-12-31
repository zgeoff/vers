import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { FightView } from './fight-view';

test('it counts the waves of a fight from one', () => {
  const rendered = render(
    <FightView
      frame={{
        atMs: 5001,
        encounter: { kind: 'waves', group: 1, groups: 5 },
        end: 'running',
        fighters: [],
      }}
    />,
  );

  expect(rendered.getByText('Wave 2 of 5')).toBeVisible();
});

test('it shows the seconds left while wolves keep arriving', () => {
  const rendered = render(
    <FightView
      frame={{
        atMs: 5001,
        encounter: { kind: 'arrivals', endsAtMs: 60_000 },
        end: 'running',
        fighters: [],
      }}
    />,
  );

  expect(rendered.getByText('55 s left')).toBeVisible();
});
