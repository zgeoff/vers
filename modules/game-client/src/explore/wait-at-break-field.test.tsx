import { expect, mock, test } from 'bun:test';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WaitAtBreakField } from './wait-at-break-field';

test('it shows the setting it is given, and asks to change it on a click', async () => {
  const user = userEvent.setup();
  const handleToggle = mock<() => void>();
  const rendered = render(<WaitAtBreakField isChecked onToggle={handleToggle} />);
  const checkbox = rendered.getByRole('checkbox', { name: 'Wait for me between stages' });

  expect(checkbox).toBeChecked();

  await user.click(checkbox);

  expect(handleToggle).toHaveBeenCalledTimes(1);
});
