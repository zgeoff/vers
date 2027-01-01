import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { checkRelease, delivery, trackRequests } from './check-release';
import { checkReturn, hidePage, watchSummary } from './check-visibility';
import { appHeader } from './constants';
import { holdDelivery } from './hold-delivery';
import { openActivity } from './open-activity';
import { rejectClose } from './reject-close';

for (const loss of [
  'opening',
  'none',
  'connected',
  'network',
  'manual',
  'failed-save',
  'hidden',
  'delivery',
]) {
  test(`Activity pays once with lost reply: ${loss}`, async ({ page }, info) => {
    const delivered =
      loss === 'failed-save' || loss === 'opening'
        ? await rejectClose(page, loss === 'opening')
        : undefined;

    const requests = trackRequests(page);

    await watchSummary(page, loss);

    const activity = await openActivity(page, info);

    const button = activity.button;
    const capture = activity.capture;
    const ledger = activity.ledger;
    const read = activity.read;
    const state = activity.state;

    try {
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
        await expect(ledger).toHaveCount(0);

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
        await expect(ledger).toHaveCount(0);
      } else if (loss !== 'connected') {
        await expect(state).toContainText('unsent');

        await capture('unsent');
        await button('Restart device').click();

        await expect(state).toContainText('unsent');
      }

      let dropped = 0;

      await page.route('**/api/game/**', async (route) => {
        const request = route.request();

        expect(request.headers()['x-vers-app']).toBe(appHeader['x-vers-app']);

        if (
          dropped ||
          loss !== 'delivery' ||
          !request.url().endsWith('/deliver') ||
          delivery.parse(request.postDataJSON()).json.links.length === 0
        ) {
          await route.continue();

          return;
        }

        const reply = await route.fetch();
        const data: unknown = await reply.json();

        expect(data).toMatchObject({ json: { outcome: { kind: 'landed' } } });

        dropped++;

        await route.abort();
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

        await expect(ledger).toHaveCount(0);

        await capture('stored');
        await button('Resume proof').click();
      } else {
        await expect(button('Resume proof')).toHaveCount(0);
      }

      await expect(state).toContainText('Rewards paid', { timeout: 15_000 });
      await expect(ledger).toHaveText('45 XP, 1 item, 0 gold');

      await checkPaid?.();

      const paid = await read();

      const avatarID = initial.avatars[0].avatarID;

      expect(paid.avatars).toMatchObject([{ avatarID, xp: 45 }]);

      expect(paid.rewards).toMatchObject({
        nextCursor: null,
        rewards: [{ xp: 45, items: [{ base: 'rusty-sword' }] }],
      });

      const item = paid.rewards.rewards[0]?.items[0];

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
      }

      if (loss === 'none') {
        await checkRelease(page);

        const surviving = await activity.readAvatars();

        expect(surviving).toMatchObject([{ xp: 45 }]);
      }

      const rewardsRead = page.waitForResponse('**/api/game/readRewards');

      await button('Restart device').click();
      await rewardsRead;

      await expect(ledger).toHaveText('45 XP, 1 item, 0 gold');

      const restarted = await read();

      expect(restarted).toEqual(paid);

      await writeFile(info.outputPath('payment.json'), JSON.stringify({ initial, paid }));

      await info.attach('payment', {
        body: JSON.stringify({ initial, paid }),
        contentType: 'application/json',
      });

      await writeFile(info.outputPath('requests.json'), JSON.stringify(requests));

      expect(requests.length).toBeLessThan(50);

      const expected = loss === 'delivery' ? 1 : 0;

      expect(dropped).toBe(expected);
      expect(activity.errors).toEqual([]);
    } finally {
      await activity.stop();
    }
  });
}
