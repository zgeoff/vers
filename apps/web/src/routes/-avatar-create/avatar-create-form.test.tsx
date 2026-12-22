import { expect, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as db from '@vers/mock-services/db';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { renderWithRouter } from '../../test-utils/render-with-router';
import { withRequestContext } from '../../test-utils/with-request-context';
import { AvatarCreateForm } from './avatar-create-form';

test('it renders the name field and submit button', async () => {
  await withRequestContext({}, async () => {
    const rendered = renderWithRouter(<AvatarCreateForm />);

    const nameField = await rendered.findByLabelText('Name');

    expect(nameField).toBeInTheDocument();
    expect(rendered.getByRole('button', { name: 'Create Avatar' })).toBeInTheDocument();
  });
});

test('it defaults to Trade mode with no permanence warning shown', async () => {
  await withRequestContext({}, async () => {
    const rendered = renderWithRouter(<AvatarCreateForm />);

    const tradeOption = await rendered.findByRole('radio', { name: 'Trade' });

    expect(tradeOption).toBeChecked();
    expect(rendered.queryByText(/Self-Found is permanent/u)).not.toBeInTheDocument();
  });
});

test('it shows a permanence warning when Self-Found is selected', async () => {
  const user = userEvent.setup();

  await withRequestContext({}, async () => {
    const rendered = renderWithRouter(<AvatarCreateForm />);

    const selfFoundOption = await rendered.findByRole('radio', { name: 'Self-Found' });

    await user.click(selfFoundOption);

    expect(selfFoundOption).toBeChecked();
    expect(rendered.getByText(/Self-Found is permanent/u)).toBeInTheDocument();
  });
});

test('it creates a Self-Found avatar when that option is selected', async () => {
  const user = userEvent.setup();

  const signedIn = await createSignedInUser();

  await withRequestContext({ cookies: signedIn.cookies }, async () => {
    const rendered = renderWithRouter(<AvatarCreateForm />);

    const nameField = await rendered.findByLabelText('Name');

    await user.type(nameField, 'Outlander');
    await user.click(rendered.getByRole('radio', { name: 'Self-Found' }));
    await user.click(rendered.getByRole('button', { name: 'Create Avatar' }));

    await waitFor(() => {
      const created = db.avatarCollection.findFirst((query) =>
        query.where({ name: 'Outlander', userID: signedIn.userID }),
      );

      expect(created).toMatchObject({ mode: 'self_found' });
    });
  });
});

test('it shows a failure message and allows another try when the create fails to send', async () => {
  const user = userEvent.setup();

  const rendered = renderWithRouter(
    <AvatarCreateForm action={() => Promise.reject(new Error('Service Unavailable'))} />,
  );

  const button = await rendered.findByRole('button', { name: 'Create Avatar' });

  await user.click(button);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Something went wrong. Please try again.');
  expect(rendered.getByRole('button', { name: 'Create Avatar' })).not.toBeDisabled();
});
