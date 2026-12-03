import { expect, test } from '../src/test-utils/test';
import { readWriterLock } from '../src/test-utils/verify/read-writer-lock';
import { waitForHoneypotWindow } from '../src/test-utils/verify/wait-for-honeypot-window';

test('it elects one writer without SharedWorker and promotes a survivor when the writer tab closes', async ({
  context,
  page,
}) => {
  const writerLockName = 'vers-idle-writer';

  // simulate Android Chrome: no SharedWorker in any page of this context, so the capability pick
  // takes the Web Locks path
  await context.addInitScript(() => {
    Reflect.deleteProperty(globalThis, 'SharedWorker');
  });

  await page.goto('/login');

  // hydration gate: the login form's submit handler attaches only once React commits; an earlier
  // click falls back to the browser's native GET submit and never leaves /login
  await page.locator('html[data-hydrated]').waitFor();
  await page.getByLabel('Email').fill('e2e-web-locks@vers.test');
  await page.getByLabel('Password').fill('password123');

  await waitForHoneypotWindow(page);

  await page.getByRole('button', { exact: true, name: 'Login' }).click();

  await expect(page).toHaveURL(/\/respite$/u);

  const consoleErrors: Array<string> = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  await expect
    .poll(async () => {
      const probe = await readWriterLock(page, writerLockName);

      return probe.heldClientIDs.length;
    })
    .toBe(1);

  const firstProbe = await readWriterLock(page, writerLockName);

  expect(firstProbe.pendingCount).toBe(0);

  const secondPage = await context.newPage();

  await secondPage.goto('/respite');

  await expect(secondPage).toHaveURL(/\/respite$/u);

  // attached after the initial load settles, matching the other game specs: load-time noise (the
  // pre-existing data-URI font CSP reports) is not what this spec asserts on
  secondPage.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  await expect
    .poll(async () => {
      const probe = await readWriterLock(secondPage, writerLockName);

      return probe.pendingCount;
    })
    .toBe(1);

  const bothOpenProbe = await readWriterLock(secondPage, writerLockName);

  expect(bothOpenProbe.heldClientIDs).toStrictEqual(firstProbe.heldClientIDs);

  // closing the writer tab kills its worker; the browser releases the lock and promotes the
  // survivor's worker as the new writer
  await page.close();

  await expect
    .poll(async () => {
      const probe = await readWriterLock(secondPage, writerLockName);

      return probe.heldClientIDs.length === 1 && probe.pendingCount === 0;
    })
    .toBe(true);

  const succeededProbe = await readWriterLock(secondPage, writerLockName);

  expect(succeededProbe.heldClientIDs).not.toStrictEqual(firstProbe.heldClientIDs);

  await secondPage.getByRole('link', { exact: true, name: 'Explore' }).click();

  await expect(secondPage).toHaveURL(/\/explore$/u);

  expect(consoleErrors).toStrictEqual([]);
});
