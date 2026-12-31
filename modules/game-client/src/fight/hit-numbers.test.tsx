import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { HitNumbers } from './hit-numbers';

test('it floats a whole number for each hit', () => {
  const rendered = render(
    <HitNumbers
      hits={[
        { id: 'first', amount: 12.4, lane: 0 },
        { id: 'second', amount: 0.2, lane: 1 },
      ]}
      tint="dealt"
    />,
  );

  expect(rendered.container.textContent).toBe('121');
});
