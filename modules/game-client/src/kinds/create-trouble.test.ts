import { expect, mock, test } from 'bun:test';
import { createTrouble } from './create-trouble';

test('it tells each listener of a change until the listener leaves', () => {
  const trouble = createTrouble();
  const onChange = mock(() => {});
  const leave = trouble.subscribe(onChange);

  trouble.write('other-tab');

  const during = trouble.read();

  leave();

  trouble.write(null);

  expect(during).toBe('other-tab');
  expect(trouble.read()).toBeNull();
  expect(onChange).toHaveBeenCalledTimes(1);
});
