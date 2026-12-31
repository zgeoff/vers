import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AvatarCreateForm } from './avatar-create-form';

test('it hands over the name and the way that the player chose', async () => {
  const user = userEvent.setup();
  const created: Array<unknown> = [];

  const rendered = render(
    <AvatarCreateForm
      errors={{}}
      isPending={false}
      onCreate={(avatar) => {
        created.push(avatar);
      }}
    />,
  );

  await user.type(rendered.getByLabelText('Name'), 'Outlander');
  await user.click(rendered.getByRole('radio', { name: 'Self-Found' }));
  await user.click(rendered.getByRole('button', { name: 'Create Avatar' }));

  expect(created).toStrictEqual([{ name: 'Outlander', way: 'self-found' }]);
});

test('it shows each error it is given', () => {
  const rendered = render(
    <AvatarCreateForm
      errors={{ form: 'Not sent', name: 'Name taken', way: 'No room' }}
      isPending={false}
      onCreate={() => {}}
    />,
  );

  expect(rendered.getByText('Not sent')).toBeVisible();
  expect(rendered.getByText('Name taken')).toBeVisible();
  expect(rendered.getByText('No room')).toBeVisible();
});
