import { expect, mock, test } from 'bun:test';
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithAddress } from '../test-utils/render-with-address';
import { AvatarRoster } from './avatar-roster';

test('it hands the picked avatar to its owner and marks the active one', async () => {
  const user = userEvent.setup();
  const onSelect = mock((_: string) => {});

  const rendered = renderWithAddress(
    <AvatarRoster
      activeAvatarID="one"
      avatars={[
        { id: 'one', level: 3, name: 'Karnak', way: 'trade' },
        { id: 'two', level: 1, name: 'Zetha', way: 'self-found' },
      ]}
      changes={{ onDelete: () => {}, onRename: () => {} }}
      isAtCap={false}
      isPending={false}
      message={null}
      news={null}
      onSelect={onSelect}
    />,
  );

  const cards = rendered.getAllByRole('button', { name: /Level/u });

  await user.click(rendered.getByRole('button', { name: /Zetha/u }));

  expect(cards.map((card) => card.textContent)).toStrictEqual([
    'KarnakLevel 3 · TradeActive',
    'ZethaLevel 1 · Self-Found',
  ]);

  expect(onSelect.mock.calls).toStrictEqual([['two']]);
});

test('it hands the avatar to rename and the avatar to delete to its owner', async () => {
  const onDelete = mock((_: string) => {});
  const onRename = mock((_: string) => {});

  const rendered = renderWithAddress(
    <AvatarRoster
      activeAvatarID={null}
      avatars={[
        { id: 'one', level: 3, name: 'Karnak', way: 'trade' },
        { id: 'two', level: 1, name: 'Zetha', way: 'self-found' },
      ]}
      changes={{ onDelete, onRename }}
      isAtCap={false}
      isPending={false}
      message={null}
      news={null}
      onSelect={() => {}}
    />,
  );

  const karnak = within(rendered.getByRole('region', { name: 'Karnak' }));
  const zetha = within(rendered.getByRole('region', { name: 'Zetha' }));

  await userEvent.click(karnak.getByRole('button', { name: 'Rename' }));
  await userEvent.click(zetha.getByRole('button', { name: 'Delete' }));

  expect(onRename.mock.calls).toStrictEqual([['one']]);
  expect(onDelete.mock.calls).toStrictEqual([['two']]);
});

test('it holds every card while a pick is pending', () => {
  const rendered = renderWithAddress(
    <AvatarRoster
      activeAvatarID={null}
      avatars={[{ id: 'one', level: 3, name: 'Karnak', way: 'trade' }]}
      changes={{ onDelete: () => {}, onRename: () => {} }}
      isAtCap
      isPending
      message="Karnak is out on an activity"
      news={null}
      onSelect={() => {}}
    />,
  );

  expect(rendered.getByRole('button', { name: /Karnak/u })).toBeDisabled();
  expect(rendered.getByRole('alert')).toHaveTextContent('Karnak is out on an activity');
  expect(rendered.queryByRole('link')).not.toBeInTheDocument();
});
