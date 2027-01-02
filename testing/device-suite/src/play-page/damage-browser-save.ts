import type { BrowserContext } from '@playwright/test';

// the avatars of an account, and who is signed in
type DatabaseName = 'vers-play' | 'vers-play-install';

// A browser refuses to open a database of a later version than the one asked for, so the game fails
// as it does on storage that is broken. Answers with the way to remove the database.
export async function damageBrowserSave(
  context: BrowserContext,
  site: URL,
  name: DatabaseName,
): Promise<() => Promise<void>> {
  await visitSite(context, site, { name, act: 'raise' });

  return () => visitSite(context, site, { name, act: 'remove' });
}

interface Change {
  readonly name: DatabaseName;
  readonly act: 'raise' | 'remove';
}

// does it from a page of the site that holds no game
async function visitSite(context: BrowserContext, site: URL, change: Change) {
  const page = await context.newPage();

  const address = new URL('/empty', site).href;

  await page.route(address, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(address);

  await page.evaluate(
    (given) =>
      new Promise<void>((resolve, reject) => {
        const request =
          given.act === 'raise'
            ? indexedDB.open(given.name, 99)
            : indexedDB.deleteDatabase(given.name);

        request.addEventListener('success', () => {
          if (given.act === 'raise') {
            request.result.close();
          }

          resolve();
        });

        request.addEventListener('error', () => {
          reject(new Error(`${given.name}: ${request.error?.message}`));
        });
      }),
    change,
  );

  await page.close();
}
