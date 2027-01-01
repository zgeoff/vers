import { expect } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import { z } from 'zod';
import { appHeader } from './constants';
import { startActivityServer } from './start-activity-server';

const avatarSchema = z.looseObject({ avatarID: z.string() });
const avatarsSchema = z.tuple([avatarSchema], avatarSchema);
const itemSchema = z.looseObject({ id: z.string() });
const gearSchema = z.looseObject({ item: itemSchema });
const accountSchema = z.looseObject({ counts: z.array(z.unknown()) });
const goodsSchema = z.looseObject({ gear: z.array(gearSchema), account: accountSchema });
const rewardSchema = z.looseObject({ items: z.array(itemSchema) });
const rewardsSchema = z.looseObject({ rewards: z.array(rewardSchema) });

export async function openActivity(page: Page, info: TestInfo) {
  const server = await startActivityServer();

  const errors: Array<string> = [];

  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  const button = (name: string | RegExp) => page.getByRole('button', { name });

  try {
    await page.goto(`${server.url}activity`);

    await expect(button('Start fight')).toBeEnabled();
  } catch (error) {
    await server.stop();

    throw error;
  }

  const readAvatars = async () => {
    const data = await callGame(page, 'listAvatars');

    return avatarsSchema.parse(data);
  };

  const read = async () => {
    const avatars = await readAvatars();

    const avatarID = avatars[0].avatarID;

    const rewards = await callGame(page, 'readRewards', { avatarID, cursor: null });

    const readGoods = async (afterID: string | null) => {
      const response = await callGame(page, 'readGoods', { avatarID, afterID });

      return goodsSchema.parse(response);
    };

    const goods = await readGoods(null);

    const afterID = goods.gear.at(-1)?.item.id;
    const rest = afterID === undefined ? goods : await readGoods(afterID);

    return { avatars, rewards: rewardsSchema.parse(rewards), goods, rest: rest.gear };
  };

  return {
    errors,
    button,
    read,
    readAvatars,
    state: page.getByTestId('progress'),
    ledger: page.getByTestId('ledger'),
    capture: (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) }),
    stop: server.stop,
  };
}

const replySchema = z.object({ json: z.unknown() });

async function callGame(page: Page, method: string, input?: object) {
  const origin = new URL(page.url()).origin;

  const visit = await page.locator('meta[name=activity-visit]').getAttribute('content');

  const response = await page.request.post(new URL(`/api/game/${method}`, origin).href, {
    headers: { origin, ...appHeader, 'x-activity-visit': z.string().parse(visit) },
    data: { json: input },
  });

  expect(response.status()).toBe(200);

  const data: unknown = await response.json();

  return replySchema.parse(data).json;
}
