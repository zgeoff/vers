import { expect, test } from '@playwright/test';
import { featureCallSchema } from '@vers/feature-contract';
import { z } from 'zod';
import { openActivity } from '../open-activity';

const featureCall = z.object({ json: featureCallSchema });
const saleInput = z.object({ yes: z.object({}).nullable() });

for (const loss of [
  'connected',
  'renew',
  'twice',
  'sale',
  'never-arrived',
  'lost-once',
  'missed-once',
]) {
  test(`Shop sells once with lost reply: ${loss}`, async ({ page }, info) => {
    const activity = await openActivity(page, info);

    const button = activity.button;
    const capture = activity.capture;
    const ledger = activity.ledger;
    const read = activity.read;

    try {
      await page.getByRole('checkbox', { name: 'Disconnect during fight' }).uncheck();

      await button('Start fight').click();

      await expect(ledger).toHaveText('45 XP, 1 item, 0 gold', { timeout: 30_000 });

      const paid = await read();

      const avatarID = paid.avatars[0].avatarID;
      const itemID = z.string().parse(paid.goods.gear[0]?.item.id);
      let dropped = 0;
      const attempts: Array<number> = [];
      let original = '';
      const calls: Array<string> = [];
      let recovering = false;

      await page.route('**/api/features/callFeature', async (route) => {
        const request = route.request();
        const call = featureCall.parse(request.postDataJSON()).json;
        const selling = call.name === 'sell' && saleInput.parse(call.input).yes !== null;

        if (recovering) {
          calls.push(call.name);
        }

        if (!selling || recovering) {
          await route.continue();

          return;
        }

        if ((loss === 'renew' && !dropped) || loss === 'twice') {
          dropped++;

          const reply = await route.fetch({
            postData: JSON.stringify({ json: { ...call, input: { itemID, yes: null } } }),
          });

          const quote: unknown = await reply.json();

          expect(quote).toMatchObject({ json: { answer: { kind: 'needs-yes' } } });

          await route.fulfill({ response: reply });

          return;
        }

        attempts.push(Date.now());

        original ||= request.postData() ?? '';

        expect(request.postData() === original).toBe(true);

        if (
          loss === 'never-arrived' ||
          (!dropped && loss === 'missed-once') ||
          (loss === 'sale' && dropped)
        ) {
          dropped++;

          await route.abort();

          return;
        }

        if (!dropped && (loss === 'sale' || loss === 'lost-once')) {
          const reply = await route.fetch();
          const data: unknown = await reply.json();

          expect(data).toMatchObject({ json: { answer: { kind: 'done' } } });

          dropped++;

          await route.abort();

          return;
        }

        await route.continue();
      });

      await button('Shop').click();

      await expect(page.getByText('rusty-sword · 20 gold')).toBeVisible();

      let signed = 0;

      page.on('request', (request) => {
        if (request.url().endsWith('/approve')) {
          signed++;
        }
      });

      const origin = button(/^Sell /u);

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

      await origin.click();

      const terms = page.getByRole('region', { name: 'Payment confirmation' });
      const details = terms.getByText('Transaction details', { exact: true });

      await expect(details).toBeFocused();

      for (const line of ['Burn rusty sword', `Give 20 gold: bought ${itemID}`]) {
        await expect(terms.getByText(line, { exact: true })).toBeInViewport({ ratio: 1 });
      }

      await expect(terms.getByText(itemID, { exact: true })).toBeHidden();

      await capture('summary');

      await page.keyboard.press('Enter');

      await expect(details).toBeFocused();

      for (const line of [avatarID, itemID, 'shop']) {
        await expect(terms.getByText(line, { exact: true })).toBeInViewport({ ratio: 1 });
      }

      const fits = await terms.evaluate((node) => node.scrollWidth <= node.clientWidth);

      expect(fits).toBe(true);

      await expect(button('Cancel')).toBeInViewport({ ratio: 1 });

      await capture('terms');

      await page.keyboard.press('Tab');

      await expect(button('Confirm')).toBeFocused();

      expect(signed).toBe(0);

      const approval = page.waitForRequest('**/approve');

      await page.keyboard.press('Enter');

      const approved = await approval;

      expect(approved.postDataJSON()).toEqual({
        by: avatarID,
        feature: 'shop',
        key: itemID,
        moves: [
          {
            kind: 'burn',
            from: { kind: 'avatar', avatarID },
            goods: { items: [itemID], counts: [] },
          },
          {
            kind: 'give',
            from: { kind: 'faucet', reason: `bought ${itemID}` },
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

        await expect(button('Confirm')).toBeFocused();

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
          json: { avatarID, feature: 'shop', name: 'sell', input: { itemID, yes: null } },
        });

        const result: unknown = await reply.json();

        const expectedAnswer = loss === 'sale' ? 'done' : 'needs-yes';

        expect(result).toMatchObject({ json: { answer: { kind: expectedAnswer } } });
        expect(calls[0]).toBe('sell');
        expect(signed).toBe(1);

        if (loss === 'never-arrived') {
          await expect(origin).toBeEnabled();
          await expect(button('Confirm')).toHaveCount(0);

          expect(calls).toEqual(['sell']);
          expect(signed).toBe(1);

          await capture('reopened');

          await origin.click();

          expect(signed).toBe(1);

          await button('Cancel').press('Enter');

          await expect(origin).toBeFocused();

          await origin.press('Enter');

          const renewed = page.waitForRequest('**/approve');

          await button('Confirm').click();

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
      await button('Back to Activity').click();

      await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

      const reopened = Promise.all([
        page.waitForResponse('**/api/game/readRewards'),
        page.waitForResponse('**/api/game/readGoods'),
      ]);

      await button('Restart device').click();

      const [rewards, goods] = await reopened;
      const shown: unknown = await Promise.all([rewards.json(), goods.json()]);

      await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

      const sold = await read();

      expect(shown).toMatchObject([{ json: sold.rewards }, { json: sold.goods }]);
      expect(sold.avatars).toMatchObject([{ avatarID, xp: 45 }]);
      expect(sold.rewards).toEqual(paid.rewards);
      expect(sold.goods.gear).toEqual([]);
      expect(sold.goods.account.counts).toMatchObject([{ name: 'gold', amount: 20 }]);
      expect(activity.errors).toEqual([]);

      const approvals = loss === 'renew' || loss === 'never-arrived' ? 2 : 1;

      expect(signed).toBe(approvals);

      const exhausted = loss === 'sale' || loss === 'never-arrived';
      const firstLoss = loss === 'connected' ? 0 : 1;
      const expected = exhausted ? 4 : firstLoss;

      expect(dropped).toBe(expected);

      const firstRetry = loss.endsWith('-once') ? [1000] : [];
      const delays = exhausted ? [1000, 2000, 4000] : firstRetry;

      expect(attempts).toHaveLength(delays.length + 1);

      for (const [index, delay] of delays.entries()) {
        const elapsed = Number(attempts[index + 1]) - Number(attempts[index]);

        expect(elapsed).toBeGreaterThanOrEqual(delay - 50);
        expect(elapsed).toBeLessThan(delay + 1000);
      }
    } finally {
      await activity.stop();
    }
  });
}
