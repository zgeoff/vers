import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { z } from 'zod';
import { checkRelease, delivery, featureCall, saleInput, trackRequests } from './check-release';
import { checkReturn, hidePage, watchSummary } from './check-visibility';
import { appHeader } from './constants';
import { holdDelivery } from './hold-delivery';
import { rejectClose } from './reject-close';

const replySchema = z.object({ json: z.unknown() });
const avatarsSchema = z.array(z.looseObject({ avatarID: z.string() })).nonempty();
const itemSchema = z.looseObject({ id: z.string() });
const countsSchema = z.array(z.unknown());
const rewardSchema = z.looseObject({ items: z.array(itemSchema) });

const goodsSchema = z.looseObject({
  gear: z.array(z.looseObject({ item: itemSchema })),
  account: z.looseObject({ counts: countsSchema }),
});

const rewardsSchema = z.looseObject({
  rewards: z.array(rewardSchema),
});

for (const loss of [
  'opening',
  'none',
  'connected',
  'network',
  'manual',
  'failed-save',
  'renew',
  'twice',
  'delivery',
  'sale',
  'never-arrived',
  'lost-once',
  'missed-once',
]) {
  test(`Activity pays once with lost reply: ${loss}`, async ({ page }, info) => {
    const delivered =
      loss === 'failed-save' || loss === 'opening'
        ? await rejectClose(page, loss === 'opening')
        : undefined;

    const entry = new URL('../../../testing/foundation/src/bin/serve-activity.ts', import.meta.url);

    const server = spawn('bun', ['--no-env-file', fileURLToPath(entry)], {
      cwd: new URL('../../../', import.meta.url),
      stdio: ['pipe', 'pipe', 'inherit'],
    });

    try {
      const lines = createInterface({ input: server.stdout });

      const event: unknown = await Promise.race([
        once(lines, 'line'),
        once(server, 'exit').then(() => {
          throw new Error('Activity harness stopped');
        }),
      ]);

      const [url] = z.tuple([z.string()]).parse(event);
      const errors: Array<string> = [];

      page.on('pageerror', (error) => {
        errors.push(error.message);
      });

      const capture = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
      const button = (name: string | RegExp) => page.getByRole('button', { name });
      const state = page.getByTestId('progress');
      const requests = trackRequests(page);

      await watchSummary(page, loss);

      await page.goto(`${url}activity`);

      await expect(button('Start fight')).toBeEnabled();

      const call = async (method: string, input?: object, target = page) => {
        const origin = new URL(target.url()).origin;

        const visit = await target.locator('meta[name=activity-visit]').getAttribute('content');

        const response = await target.request.post(new URL(`/api/game/${method}`, origin).href, {
          headers: { origin, ...appHeader, 'x-activity-visit': z.string().parse(visit) },
          data: { json: input },
        });

        expect(response.status()).toBe(200);

        const data: unknown = await response.json();

        return replySchema.parse(data).json;
      };

      const readAvatars = async () => {
        const data = await call('listAvatars');

        return avatarsSchema.parse(data);
      };

      const read = async () => {
        const avatars = await readAvatars();

        const avatarID = z.string().parse(avatars[0]?.avatarID);

        const data = await call('readRewards', { avatarID, cursor: null });

        const rewards = rewardsSchema.parse(data);

        const readGoods = async (afterID: string | null) => {
          const response = await call('readGoods', { avatarID, afterID });

          return goodsSchema.parse(response);
        };

        const goods = await readGoods(null);

        const afterID = goods.gear.at(-1)?.item.id;
        const rest = afterID === undefined ? goods : await readGoods(afterID);

        return { avatars, rewards, goods, rest: rest.gear };
      };

      const initial = await read();

      expect(initial.avatars).toMatchObject([{ xp: 0 }]);
      expect(initial.goods.gear).toEqual([]);
      expect(initial.rewards.rewards).toEqual([]);
      expect(initial.goods.account.counts).toEqual([]);

      const disconnect = page.getByRole('checkbox', { name: 'Disconnect during fight' });

      await expect(disconnect).toBeChecked();

      const transport = loss === 'network' || loss === 'manual';

      if (loss === 'connected' || transport) {
        await disconnect.uncheck();
      }

      const hold = loss === 'none' || loss === 'delivery';
      const control = page.getByRole('checkbox', { name: 'Hold proof for testing' });

      await expect(control).not.toBeChecked();

      if (hold) {
        await control.check();
      }

      await button('Start fight').click();

      if (loss === 'opening') {
        await expect(state).toContainText('paused');

        await button('Retry save').click();
      }

      await expect(page.locator('.preview-fight')).toBeVisible();

      const timer = page.locator('.preview-fight').getByText(/^\d+\.\d+ s$/u);
      let failedDelivery = false;

      page.on('requestfailed', (request) => {
        if (
          request.url().endsWith('/deliver') &&
          request.failure()?.errorText === 'net::ERR_INTERNET_DISCONNECTED'
        ) {
          failedDelivery = true;
        }
      });

      if (loss !== 'connected') {
        await expect(timer).toHaveText(/^0\.(?!000)\d+ s$/u);

        await page.context().setOffline(true);
      }

      const reachable = await page.evaluate(async () => {
        try {
          const response = await fetch('/health', { cache: 'no-store' });

          return response.ok;
        } catch {
          return false;
        }
      });

      expect(reachable).toBe(loss === 'connected');

      const online = await page.evaluate(() => navigator.onLine);

      expect(online).toBe(loss === 'connected');

      const first = await timer.textContent();

      await expect(timer).not.toHaveText(first ?? '');

      await capture('live');

      await expect(state).toContainText('Fighting');

      await hidePage(page, loss);

      if (loss === 'failed-save') {
        await expect(page.locator('html')).toHaveAttribute('data-rejected-close', 'yes', {
          timeout: 15_000,
        });

        await expect(page.getByRole('alert')).toBeVisible();
        await expect(page.getByText(/^(?:Victory|Defeat)$/u)).toHaveCount(0);
        await expect(page.getByTestId('ledger')).toHaveCount(0);

        await page.context().setOffline(false);

        const unchanged = await read();

        expect(unchanged).toEqual(initial);

        await expect(state).toContainText('paused');

        await button('Retry save').click();

        await expect(state).toContainText('unsent');
        await expect(page.getByText('Victory', { exact: true })).toBeVisible();

        const retained = await read();

        expect(retained).toEqual(initial);
      }

      if (loss === 'none') {
        await button('Sleep device').click();

        await expect(button('Wake device')).toBeEnabled();

        await button(/Close/u).click();

        await page.getByRole('link', { name: 'Activity' }).click();

        await button('Wake device').click();
      }

      await expect(page.getByText('Victory')).toBeVisible({ timeout: 15_000 });

      const checkPaid = await checkReturn(page, loss);

      if (transport) {
        await expect.poll(() => failedDelivery).toBe(true);
        await expect(state).toContainText('unsent');
        await expect(button('Reconnect')).toBeEnabled();
        await expect(page.getByTestId('ledger')).toHaveCount(0);
      } else if (loss !== 'connected') {
        await expect(state).toContainText('unsent');

        await capture('unsent');
        await button('Restart device').click();

        await expect(state).toContainText('unsent');
      }

      let dropped = 0;
      const attempts: Array<number> = [];
      let original = '';
      const calls: Array<string> = [];
      let recovering = false;

      await page.route('**/api/**', async (route) => {
        const req = route.request();

        const feature = req.url().endsWith('/api/features/callFeature')
          ? featureCall.parse(req.postDataJSON()).json
          : undefined;

        const selling = feature?.name === 'sell' && saleInput.parse(feature.input).yes !== null;

        if (recovering && feature?.feature === 'shop') {
          calls.push(feature.name);
        }

        if (selling && !recovering) {
          if ((loss === 'renew' && !dropped) || loss === 'twice') {
            dropped++;

            const reply = await route.fetch({
              postData: JSON.stringify({
                json: { ...feature, input: { itemID: item.id, yes: null } },
              }),
            });

            const quote: unknown = await reply.json();

            expect(quote).toMatchObject({ json: { answer: { kind: 'needs-yes' } } });

            await route.fulfill({ response: reply });

            return;
          }

          attempts.push(Date.now());

          original ||= req.postData() ?? '';

          expect(req.postData() === original).toBe(true);

          if (
            loss === 'never-arrived' ||
            (!dropped && loss === 'missed-once') ||
            (loss === 'sale' && dropped)
          ) {
            dropped++;

            await route.abort();

            return;
          }
        }

        if (req.url().includes('/api/game/')) {
          expect(req.headers()['x-vers-app']).toBe(appHeader['x-vers-app']);
        }

        if (
          !dropped &&
          ((loss === 'delivery' &&
            req.url().endsWith('/deliver') &&
            delivery.parse(req.postDataJSON()).json.links.length > 0) ||
            ((loss === 'sale' || loss === 'lost-once' || loss === 'failed-save') && selling))
        ) {
          const reply = await route.fetch();

          expect(reply.ok()).toBeTruthy();

          const data: unknown = await reply.json();

          if (loss === 'sale' || loss === 'lost-once' || loss === 'failed-save') {
            expect(data).toMatchObject({ json: { answer: { kind: 'done' } } });
          } else {
            expect(data).toMatchObject({ json: { outcome: { kind: 'landed' } } });
          }

          dropped++;

          await route.abort();
        } else {
          await route.continue();
        }
      });

      if (loss === 'connected') {
        await expect(button('Reconnect')).toHaveCount(0);
      } else {
        const held = transport ? await holdDelivery(page) : undefined;

        const offline = await read();

        expect(offline).toEqual(initial);

        await page.context().setOffline(false);

        if (loss !== 'network') {
          await button('Reconnect').click();
        }

        if (held) {
          await held.accepted;

          await expect(state).toContainText('unsent');

          const pending = await read();

          expect(pending.rewards.rewards.length).toBeLessThanOrEqual(1);

          held.release();
        }
      }

      if (hold) {
        await expect(state).toContainText('stored');

        const unpaid = await read();

        expect(unpaid).toEqual(initial);

        await expect(page.getByTestId('ledger')).toHaveCount(0);

        await capture('stored');
        await button('Resume proof').click();
      } else {
        await expect(button('Resume proof')).toHaveCount(0);
      }

      await expect(state).toContainText('Rewards paid', { timeout: 15_000 });

      const ledger = page.getByTestId('ledger');

      await expect(ledger).toHaveText('45 XP, 1 item, 0 gold');

      await checkPaid?.();

      const paid = await read();

      const avatarID = z.string().parse(initial.avatars[0]?.avatarID);

      expect(paid.avatars).toMatchObject([{ avatarID, xp: 45 }]);

      expect(paid.rewards).toMatchObject({
        nextCursor: null,
        rewards: [{ xp: 45, items: [{ base: 'rusty-sword' }] }],
      });

      const item = itemSchema.parse(paid.rewards.rewards[0]?.items[0]);

      expect(paid.goods.gear).toEqual([{ kind: 'free', item }]);
      expect(paid.rest).toEqual([]);
      expect(paid.goods.account.counts).toEqual([]);

      await capture('reward');

      if (delivered) {
        const opens = delivered.filter((link) => link.kind === 'open-stage');
        const closes = delivered.filter((link) => link.kind === 'close-stage');

        expect(new Set(opens.map((link) => link.id)).size).toBe(1);
        expect(closes).toHaveLength(1);
        expect(closes[0]?.previousID).toBe(opens[0]?.id);
        expect(paid.rewards.rewards[0]?.['entryID']).toBe(closes[0]?.id);
        expect(errors).toEqual([]);
      }

      await button('Shop').click();

      await expect(page.getByText('rusty-sword · 20 gold')).toBeVisible();

      let signed = 0;

      page.on('request', (request) => {
        if (request.url().endsWith('/approve')) {
          signed++;
        }
      });

      const origin = page.getByRole('button', { name: /^Sell /u });

      await origin.focus();
      await page.keyboard.press('Enter');

      await expect(page.getByText('Transaction details')).toBeFocused();

      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');

      await expect(button('Cancel')).toBeFocused();

      await page.keyboard.press('Enter');

      await expect(page.getByText('Sale cancelled.')).toBeVisible();
      await expect(origin).toBeFocused();

      expect(signed).toBe(0);

      await page.getByRole('button', { name: /^Sell /u }).click();

      const terms = page.getByRole('region', { name: 'Sale confirmation' });
      const details = terms.getByText('Transaction details', { exact: true });

      await expect(details).toBeFocused();

      await expect(
        terms.getByRole('heading', { name: 'Sell Rusty Sword for 20 gold?', exact: true }),
      ).toBeInViewport({ ratio: 1 });

      await expect(
        terms.getByText('The item will leave Sage’s inventory.', { exact: true }),
      ).toBeInViewport({ ratio: 1 });

      await expect(terms.getByText(item.id, { exact: true })).toBeHidden();

      await capture('summary');

      await page.keyboard.press('Enter');

      await expect(details).toBeFocused();

      for (const line of [
        'Burn Rusty Sword',
        'Give 20 gold from faucet',
        'Avatar (actor, owner and recipient)',
        avatarID,
        'Item ID and sale key',
        item.id,
        'Reason',
        `bought ${item.id}`,
        'Feature',
        'shop',
      ]) {
        await expect(terms.getByText(line, { exact: true })).toBeInViewport({ ratio: 1 });
      }

      const fits = await terms.evaluate((node) => node.scrollWidth <= node.clientWidth);

      expect(fits).toBe(true);

      await expect(button('Cancel')).toBeInViewport({ ratio: 1 });

      await capture('terms');

      await page.keyboard.press('Tab');

      await expect(button('Confirm sale')).toBeFocused();

      expect(signed).toBe(0);

      const approval = page.waitForRequest('**/approve');

      await page.keyboard.press('Enter');

      const approved = await approval;

      expect(approved.postDataJSON()).toEqual({
        by: avatarID,
        feature: 'shop',
        key: item.id,
        moves: [
          {
            kind: 'burn',
            from: { kind: 'avatar', avatarID },
            goods: { items: [item.id], counts: [] },
          },
          {
            kind: 'give',
            from: { kind: 'faucet', reason: `bought ${item.id}` },
            to: { kind: 'avatar', avatarID },
            goods: { items: [], counts: [{ name: 'gold', amount: 20 }] },
          },
        ],
      });

      if (loss === 'renew' || loss === 'twice') {
        await expect(details).toBeFocused();

        expect(signed).toBe(1);
        expect(attempts).toHaveLength(0);

        await page.keyboard.press('Tab');

        await expect(button('Confirm sale')).toBeFocused();

        await page.keyboard.press('Enter');
      }

      if (loss === 'twice') {
        await expect(page.getByText('Something went wrong!')).toBeVisible();

        expect(signed).toBe(2);
        expect(dropped).toBe(2);
        expect(attempts).toHaveLength(0);

        const refused = await read();

        expect(refused).toEqual(paid);

        return;
      }

      if (loss === 'sale' || loss === 'never-arrived') {
        await expect(button('Check sale')).toBeVisible({ timeout: 10_000 });

        await capture('pending');
        await button('Back to Activity').click();
        await button('Restart device').click();

        await expect(button('Shop')).toBeEnabled();

        if (loss === 'never-arrived') {
          await expect(ledger).toHaveText('45 XP, 1 item, 0 gold');
        }

        recovering = true;

        const receipt = page.waitForResponse('**/api/features/callFeature');

        await button('Shop').click();

        const reply = await receipt;

        expect(reply.request().postDataJSON()).toEqual({
          json: { avatarID, feature: 'shop', name: 'sell', input: { itemID: item.id, yes: null } },
        });

        const result: unknown = await reply.json();

        const expectedAnswer = loss === 'sale' ? 'done' : 'needs-yes';

        expect(result).toMatchObject({ json: { answer: { kind: expectedAnswer } } });
        expect(calls[0]).toBe('sell');
        expect(signed).toBe(1);

        if (loss === 'never-arrived') {
          const sell = page.getByRole('button', { name: /^Sell /u });

          await expect(sell).toBeEnabled();
          await expect(button('Confirm sale')).toHaveCount(0);

          expect(calls).toEqual(['sell']);
          expect(signed).toBe(1);

          await capture('reopened');

          await sell.click();

          expect(signed).toBe(1);

          await button('Cancel').press('Enter');

          await expect(sell).toBeFocused();

          await sell.press('Enter');

          const renewed = page.waitForRequest('**/approve');

          await button('Confirm sale').click();

          const second = await renewed;

          expect(second.postDataJSON()).toEqual(approved.postDataJSON());
        }
      }

      await expect(page.getByText('Nothing to sell.')).toBeVisible();

      const shop = page.getByRole('region', { name: 'Shop' });

      await expect(shop.getByText('Item sold for 20 gold.', { exact: true })).toBeInViewport({
        ratio: 1,
      });

      await capture('refreshed');

      if (loss === 'none') {
        await checkRelease(page);

        const surviving = await readAvatars();

        expect(surviving).toMatchObject([{ xp: 45 }]);
      }

      await button('Back to Activity').click();

      await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

      const rewardsRead = page.waitForResponse('**/api/game/readRewards');
      const goodsRead = page.waitForResponse('**/api/game/readGoods');

      await button('Restart device').click();

      await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

      const [rewards, goods] = await Promise.all([rewardsRead, goodsRead]);
      const current = await readAvatars();
      const rewardData: unknown = await rewards.json();
      const goodsData: unknown = await goods.json();

      const sold = {
        avatars: current,
        rewards: rewardsSchema.parse(replySchema.parse(rewardData).json),
        goods: goodsSchema.parse(replySchema.parse(goodsData).json),
      };

      expect(sold.avatars).toMatchObject([{ avatarID, xp: 45 }]);
      expect(sold.rewards).toEqual(paid.rewards);
      expect(sold.goods.gear).toEqual([]);
      expect(sold.goods.account.counts).toMatchObject([{ name: 'gold', amount: 20 }]);

      await writeFile(info.outputPath('payment.json'), JSON.stringify({ initial, paid, sold }));

      await info.attach('payment', {
        body: JSON.stringify({ initial, paid, sold }),
        contentType: 'application/json',
      });

      await capture('paid');
      await writeFile(info.outputPath('requests.json'), JSON.stringify(requests));

      expect(requests.length).toBeLessThan(50);
      expect(errors).toEqual([]);

      const approvals = loss === 'renew' || loss === 'never-arrived' ? 2 : 1;

      expect(signed).toBe(approvals);

      const exhausted = loss === 'sale' || loss === 'never-arrived';

      const firstLoss =
        loss === 'none' || loss === 'connected' || transport || loss === 'opening' ? 0 : 1;

      const expected = exhausted ? 4 : firstLoss;

      expect(dropped).toBe(expected);

      const firstRetry = loss.endsWith('-once') || loss === 'failed-save' ? [1000] : [];
      const delays = exhausted ? [1000, 2000, 4000] : firstRetry;

      expect(attempts).toHaveLength(delays.length + 1);

      for (const [index, delay] of delays.entries()) {
        const elapsed = Number(attempts[index + 1]) - Number(attempts[index]);

        expect(elapsed).toBeGreaterThanOrEqual(delay - 50);
        expect(elapsed).toBeLessThan(delay + 1000);
      }
    } finally {
      server.stdin.end();

      if (server.exitCode === null) {
        await once(server, 'exit');
      }
    }
  });
}
