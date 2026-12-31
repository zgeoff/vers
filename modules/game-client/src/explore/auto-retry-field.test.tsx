import { expect, mock, test } from 'bun:test';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AutoRetryField } from './auto-retry-field';

test('it shows the setting it is given, and asks to change it on a click', async () => {
  const user = userEvent.setup();
  const handleToggle = mock<() => void>();
  const rendered = render(<AutoRetryField isChecked onToggle={handleToggle} />);
  const checkbox = rendered.getByRole('checkbox', { name: 'Auto-retry on failure' });

  expect(checkbox).toBeChecked();

  await user.click(checkbox);

  expect(handleToggle).toHaveBeenCalledTimes(1);
});
