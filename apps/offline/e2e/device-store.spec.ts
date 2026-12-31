import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type {
  AbortedRead,
  Check,
  ClosedStore,
  Contents,
  FailedSave,
  LostOpen,
  Upgrade,
} from '@vers/device-browser-test';
import { readCaseNames } from './read-case-names';
import { test } from './test';

test.use({ baseURL: 'http://127.0.0.1:23169' });

const faults = ['request', 'value'] as const;
const caseNames = readCaseNames();

// WebKit starts a whole browser for each test, so a few cases share one, well inside its time limit
const CASES_PER_TEST = 10;

for (const fault of faults) {
  for (let first = 0; first < caseNames.length; first += CASES_PER_TEST) {
    const names = caseNames.slice(first, first + CASES_PER_TEST);
    const range = `${first + 1} to ${first + names.length} of ${caseNames.length}`;

    test(`it passes shared store cases ${range}, with a ${fault} fault for a failed put`, async ({
      page,
    }) => {
      for (const name of names) {
        await test.step(name, async () => {
          await page.goto('/store-trial.html');

          const input = JSON.stringify([name, fault]);

          const checks = await page.evaluate<ReadonlyArray<Check>>(
            `storeTrial.runCase(...${input})`,
          );

          expect.soft(checks, name).not.toHaveLength(0);

          checkAll(name, checks);
        });
      }
    });
  }

  test(`it leaves the database as it was whichever put of a sign-in has a ${fault} fault`, async ({
    page,
  }) => {
    await page.goto('/store-trial.html');

    const puts = await page.evaluate<ReadonlyArray<string>>('storeTrial.runWatchedSave()');

    expect(puts.at(-1)).toBe('meta');

    for (const [index, table] of puts.entries()) {
      await test.step(`put ${index} of ${puts.length}, in ${table}`, async () => {
        const saved = await page.evaluate<FailedSave>(
          `storeTrial.runFailedSave('${fault}', ${index})`,
        );

        expect(saved.before['avatar']).toHaveLength(2);
        expect(saved).toStrictEqual({ ...saved, answer: 'cannot-save', after: saved.before });
      });
    }

    const unfailed = await page.evaluate<FailedSave>(
      `storeTrial.runFailedSave('${fault}', ${puts.length})`,
    );

    expect(unfailed.answer).toBe('saved');
  });
}

test('it answers an aborted read once and reads again after it', async ({ page }) => {
  await page.goto('/store-trial.html');

  const read = await page.evaluate<AbortedRead>('storeTrial.runAbortedRead()');

  expect(read).toStrictEqual({ failure: 'AbortError', unhandled: [], signInNumber: 1 });
});

test('it lets a newer build upgrade the database, and stays closed', async ({ page }) => {
  await page.goto('/store-trial.html');

  const upgrade = await page.evaluate<Upgrade>('storeTrial.runUpgrade()');

  expect(upgrade).toStrictEqual({
    closed: ['replaced'],
    answer: 'saved',
    later: 'cannot-save',
    read: 'InvalidStateError',
    reopened: 'VersionError',
    contents: upgrade.contents,
  });

  expect(upgrade.contents['account']).toMatchObject([{ value: { signInNumber: 2 } }]);
});

test('it stays closed when the browser drops the database, and a new store starts afresh', async ({
  page,
  browserName,
  baseURL,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test drop the database');

  await page.goto('/store-trial.html');

  const puts = await page.evaluate<ReadonlyArray<string>>('storeTrial.runWatchedSave()');

  await page.evaluate(`storeTrial.heldSave.start('lost', ${puts.length - 1})`);

  await removeDatabases(page, baseURL);

  const loss = await page.evaluate<ClosedStore>('storeTrial.heldSave.readLoss()');
  const answer = await page.evaluate("storeTrial.writeAccount('lost', 4)");
  const after = await page.evaluate<Contents>("storeTrial.readDatabase('lost')");

  await page.evaluate("storeTrial.writeAccount('fresh', 4)");

  const fresh = await page.evaluate<Contents>("storeTrial.readDatabase('fresh')");

  expect(loss).toStrictEqual({
    closed: ['lost'],
    answer: 'cannot-save',
    later: 'cannot-save',
    read: 'InvalidStateError',
  });

  expect(answer).toBe('saved');
  expect(after).toStrictEqual(fresh);
});

const closes = [
  { title: 'reports only the replacement', call: "replace('ended')", closed: ['replaced'] },
  { title: 'reports nothing after its owner closed it', call: 'close()', closed: [] },
];

for (const close of closes) {
  test(`it ${close.title} when the browser then drops the database under a save`, async ({
    page,
    browserName,
    baseURL,
  }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test drop the database');

    await page.goto('/store-trial.html');
    await page.evaluate("storeTrial.heldSave.start('ended', 0)");
    await page.evaluate(`storeTrial.heldSave.${close.call}`);

    await clearDatabases(page, baseURL);

    const loss = await page.evaluate<ClosedStore>('storeTrial.heldSave.readLateLoss()');

    expect(loss).toStrictEqual({
      closed: close.closed,
      answer: 'cannot-save',
      later: 'cannot-save',
      read: 'InvalidStateError',
    });
  });
}

test('it finishes a save and reports nothing when its owner closes it', async ({ page }) => {
  await page.goto('/store-trial.html');

  const store = await page.evaluate<ClosedStore>('storeTrial.runOwnerClose()');

  expect(store).toStrictEqual({
    closed: [],
    answer: 'saved',
    later: 'cannot-save',
    read: 'InvalidStateError',
  });
});

test('it fails once and tries nothing again when the browser drops the database during a reopen', async ({
  page,
  browserName,
  baseURL,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test drop the database');

  await page.goto('/store-trial.html');
  await page.evaluate("storeTrial.writeAccount('reopened', 1)");

  await removeDatabases(page, baseURL);

  await page.evaluate("storeTrial.heldOpen.start('reopened')");

  await removeDatabases(page, baseURL);

  const loss = await page.evaluate<LostOpen>("storeTrial.heldOpen.readLoss('reopened')");
  const databases = await page.evaluate('indexedDB.databases()');

  expect(loss).toStrictEqual({ failure: 'AbortError', opens: 1, closed: [] });
  expect(databases).toStrictEqual([{ name: 'probe', version: 1 }]);
});

test('it shows a half-saved sign-in when the browser ignores the abort', async ({ page }) => {
  await page.goto('/store-trial.html');
  await page.evaluate('storeTrial.breakAbort()');

  const saved = await page.evaluate<FailedSave>("storeTrial.runFailedSave('value', 5)");

  expect(saved.after).not.toStrictEqual(saved.before);
});

test('it keeps a saved sign-in after the page reloads', async ({ page }) => {
  await page.goto('/store-trial.html');

  const answer = await page.evaluate("storeTrial.writeAccount('reload', 1)");
  const before = await page.evaluate<Contents>("storeTrial.readDatabase('reload')");

  await page.reload();

  const after = await page.evaluate<Contents>("storeTrial.readDatabase('reload')");

  expect(answer).toBe('saved');
  expect(before['account']).toHaveLength(1);
  expect(after).toStrictEqual(before);
});

test('it answers cannot-save on a full disk and changes nothing', async ({
  page,
  browserName,
  baseURL,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test set the quota');

  await page.goto('/store-trial.html');

  const session = await page.context().newCDPSession(page);

  // Chromium remembers how much space was left, so the limit has to come before the first save
  await session.send('Storage.overrideQuotaForOrigin', {
    origin: baseURL ?? '',
    quotaSize: 1_000_000,
  });

  await page.evaluate("storeTrial.writeAccount('full', 1)");

  const saved = await page.evaluate<FailedSave>("storeTrial.runLargeSave('full', 5_000_000)");

  expect(saved.before['account']).toHaveLength(1);
  expect(saved).toStrictEqual({ ...saved, answer: 'cannot-save', after: saved.before });
});

async function clearDatabases(page: Page, origin = '') {
  const session = await page.context().newCDPSession(page);

  await session.send('Storage.clearDataForOrigin', { origin, storageTypes: 'indexeddb' });
}

async function removeDatabases(page: Page, origin?: string) {
  await clearDatabases(page, origin);

  // For a moment after the clear, Chromium fails every open that the page makes
  await expect.poll(() => page.evaluate('storeTrial.probeDatabase()')).toBe(true);
}

function checkAll(name: string, checks: ReadonlyArray<Check>) {
  for (const check of checks) {
    const actual = expect.soft(check.actual, name);

    if (check.matcher === 'toMatchObject') {
      actual.toMatchObject({ ...check.expected });
      continue;
    }

    const matchers = {
      toBe: () => {
        actual.toBe(check.expected);
      },
      toBeDifferent: () => {
        actual.not.toBe(check.expected);
      },
      toBeNull: () => {
        actual.toBeNull();
      },
      toBeUndefined: () => {
        actual.toBeUndefined();
      },
      toStrictEqual: () => {
        actual.toStrictEqual(check.expected);
      },
    };

    matchers[check.matcher]();
  }
}
