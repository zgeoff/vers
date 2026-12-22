import { signIn } from '../src/test-utils/sign-in';
import { expect, test } from '../src/test-utils/test';

test('it answers the eleventh sign-in in a minute with a 429 and asks the player to wait', async ({
  page,
}) => {
  const statuses: Array<number> = [];

  page.on('response', (response) => {
    if (response.request().method() === 'POST' && response.url().includes('/_serverFn/')) {
      statuses.push(response.status());
    }
  });

  const submit = page.getByRole('button', { exact: true, name: 'Login' });

  await signIn(page, 'e2e-account-form-limit@vers.test');

  await expect.poll(() => statuses.length).toBe(1);

  for (let count = 2; count <= 11; count += 1) {
    await expect(submit).toBeEnabled();

    await submit.click();

    await expect.poll(() => statuses.length).toBe(count);
  }

  expect(statuses.at(9)).not.toBe(429);
  expect(statuses.at(10)).toBe(429);

  await expect(page.getByText('Too many tries. Please wait a minute')).toBeVisible();
});
