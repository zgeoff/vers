import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { startApp } from './start-app';
import { startPage } from './start-page';

async function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-workshop-page-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const workshop = await startApp({ folder });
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

test('it opens the live game for a page that was started on it', async () => {
  const programs = createTempDir('programs').path;
  const op = createStubBin(programs, 'op', { answers: [{ args: [], exitCode: 1 }] });

  createStubBin(programs, 'flyctl');
  updateEnv('PATH', `${programs}:${process.env['PATH'] ?? ''}`);

  const workshop = await startApp({ isLive: true });
  const page = await startPage({ ...workshop, port: 0 });

  onTestFinished(() => page.stop());

  const answer = await fetch(`${page.url}rpc/content/pull`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ json: {} }),
  });

  expect(answer.status).toBe(503);
  expect(op.readCalls()).toBeArrayOfSize(1);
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
