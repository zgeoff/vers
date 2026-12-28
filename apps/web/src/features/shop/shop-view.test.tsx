import { expect, test } from 'bun:test';
import { fireEvent, render } from '@testing-library/react';
import { ShopView } from './shop-view';

test('it explains why selling needs a connection', () => {
  const view = render(<ShopView connected={false} />);

  expect(view.getByText('Connect to sell items.')).toBeInTheDocument();
});

test('it asks only the open host for consent and refreshes after cancellation', async () => {
  const calls: Array<string> = [];

  const view = render(
    <ShopView
      connected
      avatarID="ada"
      describe={() => 'unused'}
      offers={[{ itemID: 'blade', base: 'Iron sword', price: 20 }]}
      payWithYes={async (feature, call) => {
        calls.push(feature);

        await call(null);

        return { kind: 'cancelled' };
      }}
      sell={(input) => {
        calls.push(JSON.stringify(input));

        return Promise.resolve({ kind: 'needs-yes', ask: { key: 'blade', moves: [] } });
      }}
      refresh={() => {
        calls.push('refresh');
      }}
    />,
  );

  fireEvent.click(view.getByRole('button', { name: 'Sell Iron sword' }));

  const message = await view.findByText('Sale cancelled.');

  expect(message).toBeInTheDocument();
  expect(calls).toStrictEqual(['shop', '{"itemID":"blade","yes":null}', 'refresh']);
});

test.each([
  { answer: { kind: 'unknown' }, message: 'Sale pending. The result is still unknown.' },
  {
    answer: { kind: 'refused', why: 'over-daily-limit' },
    message: 'The shop buys again after midnight UTC.',
  },
  { answer: { kind: 'refused', why: 'held' }, message: 'That item is held.' },
] as const)('it shows the host result %o', async (trial) => {
  const view = render(
    <ShopView
      connected
      avatarID="ada"
      offers={[{ itemID: 'blade', base: 'Sword', price: 20 }]}
      payWithYes={() => Promise.resolve(trial.answer)}
      sell={() => Promise.resolve(trial.answer)}
      describe={() => 'That item is held.'}
      refresh={() => {}}
    />,
  );

  fireEvent.click(view.getByRole('button', { name: 'Sell Sword' }));

  const message = await view.findByText(trial.message);

  expect(message).toBeInTheDocument();
});

test('it sends each signed sale through the host that opened the avatar', async () => {
  const sent: Array<string> = [];

  const host = (avatarID: string) => (
    <ShopView<string>
      connected
      avatarID={avatarID}
      offers={[{ itemID: avatarID, base: avatarID, price: 15 }]}
      payWithYes={async (feature, call) => {
        const answer = await call(null);

        if (answer.kind !== 'needs-yes') {
          return answer;
        }

        const paid = await call(`${feature}-${avatarID}`);

        if (paid.kind === 'needs-yes') {
          throw new Error('Unexpected second request');
        }

        return paid;
      }}
      sell={(input) => {
        if (input.yes === null) {
          return Promise.resolve({ kind: 'needs-yes', ask: { key: input.itemID, moves: [] } });
        }

        sent.push(`${input.itemID} ${input.yes}`);

        return Promise.resolve({ kind: 'done', moved: [] });
      }}
      describe={() => `${avatarID} sold`}
      refresh={() => {}}
    />
  );

  const view = render(
    <>
      {host('ada')}
      {host('bo')}
    </>,
  );

  fireEvent.click(view.getByRole('button', { name: 'Sell bo' }));

  await view.findByText('bo sold');

  expect(sent).toStrictEqual(['bo shop-bo']);

  fireEvent.click(view.getByRole('button', { name: 'Sell ada' }));

  await view.findByText('ada sold');

  expect(sent).toStrictEqual(['bo shop-bo', 'ada shop-ada']);
});
