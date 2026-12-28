import { expect } from '@playwright/test';
import type { Contents, HeldSave } from '@vers/device-browser-test';
import { test } from './test';

test.use({ baseURL: 'http://127.0.0.1:43169' });

// WebKit starts through a script of its own, so this launcher's PID isn't the browser's. Firefox
// hasn't been shown to work through it.
test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium gives the test its PID');

test('it keeps none of a save when the browser is killed before the commit', async ({ owned }) => {
  const first = await owned.open();
  const page = await first.newPage();

  await page.goto('/store-trial.html');

  const puts = await page.evaluate<ReadonlyArray<string>>('storeTrial.runWatchedSave()');

  const held = await page.evaluate<HeldSave>(
    `storeTrial.heldSave.start('killed', ${puts.length - 1})`,
  );

  await owned.stop();

  const second = await owned.open();
  const reopened = await second.newPage();

  await reopened.goto('/store-trial.html');

  const after = await reopened.evaluate<Contents>("storeTrial.readDatabase('killed')");

  expect(held.before['account']).toMatchObject([{ value: { signInNumber: 1 } }]);
  expect(held.uncommitted).toMatchObject([{ value: { signInNumber: 2 } }]);
  expect(after).toStrictEqual(held.before);
});

test('it keeps a whole save that answered before the browser is killed', async ({ owned }) => {
  const first = await owned.open();
  const page = await first.newPage();

  await page.goto('/store-trial.html');
  await page.evaluate("storeTrial.writeAccount('answered', 1)");

  const answer = await page.evaluate("storeTrial.writeAccount('answered', 2)");
  const before = await page.evaluate<Contents>("storeTrial.readDatabase('answered')");

  await owned.stop();

  const second = await owned.open();
  const reopened = await second.newPage();

  await reopened.goto('/store-trial.html');

  const after = await reopened.evaluate<Contents>("storeTrial.readDatabase('answered')");

  expect(answer).toBe('saved');
  expect(before['account']).toMatchObject([{ value: { signInNumber: 2 } }]);
  expect(after).toStrictEqual(before);
});
