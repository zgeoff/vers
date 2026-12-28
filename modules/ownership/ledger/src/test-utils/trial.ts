import { dirname, join } from 'node:path';
import { chromium } from '@playwright/test';

const entrypoint = join(import.meta.dir, 'ledger-worker.ts');

const build = await Bun.build({
  entrypoints: [entrypoint],
  target: 'browser',
});

const [worker] = build.outputs;

if (!build.success || !worker) {
  throw new AggregateError(build.logs, 'Ledger trial build failed');
}

const fixture = Bun.resolveSync('@vers/sqlite-test/browser', import.meta.dir);
const adapter = Bun.resolveSync('@vers/sqlite-browser', dirname(fixture));
const wasm = join(dirname(adapter), '../node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm');

const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  routes: {
    '/': () => new Response('<html></html>', { headers }),
    '/ledger.js': () => new Response(worker, { headers }),
    '/sqlite3.wasm': () => new Response(Bun.file(wasm), { headers }),
  },
});

try {
  const path = Bun.which('chromium');
  const options = path === null ? {} : { executablePath: path };

  const browser = await chromium.launch(options);

  try {
    const page = await browser.newPage();

    await page.goto(server.url.href);

    const result = await page.evaluate(
      () =>
        new Promise<unknown>((resolve, reject) => {
          const runner = new Worker('/ledger.js', { type: 'module' });

          runner.addEventListener('message', (event) => {
            resolve(event.data);
          });

          runner.addEventListener('error', (event) => {
            reject(new Error(event.message));
          });
        }),
    );

    console.log(result);
  } finally {
    await browser.close();
  }
} finally {
  await server.stop(true);
}
