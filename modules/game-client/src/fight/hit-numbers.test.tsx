import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { HitNumbers } from './hit-numbers';

test('it floats a whole number for each hit, and a smaller one for what an effect takes', () => {
  const rendered = render(
    <HitNumbers
      hits={[
        { id: 'first', amount: 12.4, isSmall: false, lane: 0 },
        { id: 'second', amount: 0.2, isSmall: false, lane: 1 },
        { id: 'third', amount: 3, isSmall: true, lane: 2 },
      ]}
      tint="dealt"
    />,
  );

  const hit = rendered.getByText('12');

  expect(rendered.container.textContent).toBe('1213');
  expect(hit).toHaveClass('fs_lg');
  expect(rendered.getByText('1')).toHaveClass('fs_lg');
  expect(rendered.getByText('3')).toHaveClass('fs_2xs');
});
