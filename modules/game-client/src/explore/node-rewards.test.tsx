import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { NodeRewards } from './node-rewards';

test('it lists each item with its affixes, and says what is still on its way', () => {
  const rendered = render(
    <NodeRewards
      hasFailed={false}
      items={[{ id: '0-0', name: 'rare sword', affixes: [{ id: 'keen', text: 'keen +3' }] }]}
      pending="1 fight waits for its rewards."
    />,
  );

  expect(rendered.getByRole('listitem')).toHaveTextContent('rare swordkeen +3');

  expect(rendered.getByTestId('activity-rewards-pending')).toHaveTextContent(
    '1 fight waits for its rewards.',
  );
});

test('it says nothing but its title when nothing is on its way', () => {
  const rendered = render(<NodeRewards hasFailed={false} items={[]} pending={null} />);

  expect(rendered.getByTestId('activity-rewards-panel')).toHaveTextContent(/^Rewards$/u);
});

test('it says that the rewards could not be loaded', () => {
  const rendered = render(<NodeRewards hasFailed items={[]} pending={null} />);

  expect(rendered.getByTestId('activity-rewards-panel')).toHaveTextContent(
    'Rewards could not be loaded.',
  );
});
