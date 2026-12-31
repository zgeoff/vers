import { expect, test } from 'bun:test';
import { renderWithAddress } from '../test-utils/render-with-address';
import { AvatarChip } from './avatar-chip';

test('it links to the create sheet when the account has no avatar', () => {
  const rendered = renderWithAddress(<AvatarChip avatarName={null} />);

  expect(rendered.getByRole('link', { name: 'Create avatar' })).toHaveAttribute(
    'href',
    '/game/avatars/create',
  );
});

test('it links to the roster with the initial of the avatar in play', () => {
  const rendered = renderWithAddress(<AvatarChip avatarName="karnak" />);
  const link = rendered.getByRole('link', { name: 'Switch avatar (karnak)' });

  expect(link).toHaveAttribute('href', '/game/avatars');
  expect(link).toHaveTextContent('K');
});
