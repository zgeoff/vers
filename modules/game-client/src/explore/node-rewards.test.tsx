import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { NodeRewards } from './node-rewards';

test('it lists each item with its affixes, and says how many are still on their way', () => {
  const rendered = render(
    <NodeRewards
      items={[{ id: '0-0', name: 'rare sword', affixes: [{ id: 'keen', text: 'keen +3' }] }]}
      pendingCount={1}
    />,
  );

  expect(rendered.getByRole('listitem')).toHaveTextContent('rare swordkeen +3');

  expect(rendered.getByTestId('activity-rewards-pending')).toHaveTextContent(
    'Catching up… 1 reward pending.',
  );
});

test('it says nothing of pending rewards when none are on their way', () => {
  const rendered = render(<NodeRewards items={[]} pendingCount={0} />);

  expect(rendered.getByRole('heading', { name: 'Rewards' })).toBeVisible();
  expect(rendered.queryByTestId('activity-rewards-pending')).not.toBeInTheDocument();
});
