import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startWorkshop } from '@vers/workshop-cli';
import { startPage } from './start-page';

async function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-workshop-page-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const workshop = await startWorkshop({ folder });
  const page = await startPage({ ...workshop, port: 0 });

  onTestFinished(() => page.stop());

  return { url: page.url };
}

test('it serves a page that no other site can show in a frame', async () => {
  const ctx = await setupTest();
  const answer = await fetch(ctx.url);

  expect({
    status: answer.status,
    policy: answer.headers.get('content-security-policy'),
  }).toStrictEqual({ status: 200, policy: "frame-ancestors 'none'" });
});

test('it refuses a call that the page did not send', async () => {
  const ctx = await setupTest();

  const answer = await fetch(`${ctx.url}rpc/draft/list`, {
    method: 'POST',
    headers: { 'sec-fetch-site': 'cross-site' },
  });

  expect(answer.status).toBe(403);
});

test('it answers nothing for a file that is not part of the page', async () => {
  const ctx = await setupTest();
  const answer = await fetch(`${ctx.url}package.json`);

  expect(answer.status).toBe(404);
});
