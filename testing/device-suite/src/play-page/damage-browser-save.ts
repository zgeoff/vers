import type { BrowserContext } from '@playwright/test';

// A browser refuses to open a database of a later version than the one asked for, so the page and its
// worker both fail as they do on storage that is broken. Answers with the way to remove it all.
export async function damageBrowserSave(
  context: BrowserContext,
  site: URL,
): Promise<() => Promise<void>> {
  await visitSite(context, site, 'raise');

  return () => visitSite(context, site, 'remove');
}

// what the browser holds for the avatars of an account
const DATABASES = ['vers-play', 'vers-play-install'];

// does it from a page of the site that holds no game
async function visitSite(context: BrowserContext, site: URL, act: 'raise' | 'remove') {
  const page = await context.newPage();

  const address = new URL('/empty', site).href;

  await page.route(address, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(address);

  await page.evaluate(
    async (given) => {
      for (const name of given.names) {
        await new Promise<void>((resolve, reject) => {
          const request =
            given.act === 'raise' ? indexedDB.open(name, 99) : indexedDB.deleteDatabase(name);

          request.addEventListener('success', () => {
            if (given.act === 'raise') {
              request.result.close();
            }

            resolve();
          });

          request.addEventListener('error', () => {
            reject(new Error(`${name}: ${request.error?.message}`));
          });
        });
      }
    },
    { names: DATABASES, act },
  );

  await page.close();
}
