import { chromium, firefox, webkit } from '@playwright/test';

export async function runBrowser(
  engine: 'chromium' | 'firefox' | 'webkit',
  source: string,
  fixtures: string,
) {
  const browsers = { chromium, firefox, webkit };
  const binary = engine === 'chromium' ? process.env['RULES_CHROME'] : undefined;
  const options = binary === undefined ? {} : { executablePath: binary };
  const home = process.env['RULES_BROWSER_HOME'];
  const launch = home === undefined ? options : { ...options, env: { ...process.env, HOME: home } };

  const browser = await browsers[engine].launch(launch);

  try {
    const page = await browser.newPage();

    const worker = `
import * as rules from './rules.js';
import { runFixtures } from './fixtures.js';
try {
  postMessage({ result: JSON.stringify(runFixtures(rules)) });
} catch (error) {
  postMessage({ error: String(error) + ' ' + error.stack });
}`;

    const files = new Map([
      ['/worker.js', worker],
      ['/rules.js', source],
      ['/fixtures.js', fixtures],
    ]);

    await page.context().route('**/*', (route) => {
      const path = new URL(route.request().url()).pathname;

      const body = files.get(path);

      if (path === '/') {
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>Rules</title>',
        });
      }

      return body === undefined
        ? route.abort()
        : route.fulfill({ contentType: 'text/javascript', body });
    });

    await page.goto('https://rules.invalid/');

    return await page.evaluate<string>(`new Promise((resolve,reject)=>{
 const worker=new Worker('/worker.js',{type:'module'});
 const deadline=setTimeout(()=>{worker.terminate();reject(new Error("Rules worker timed out"));},120000);
 worker.onmessage=event=>{clearTimeout(deadline);event.data.error?reject(new Error(event.data.error)):resolve(event.data.result);};
 worker.onerror=event=>reject(new Error('Worker failed '+event.message));
 })`);
  } finally {
    await browser.close();
  }
}
