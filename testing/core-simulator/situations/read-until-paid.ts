import type { World } from '../start-world';

// Reads once, lets the payment go on, and reads with no pause until a whole round comes after it.
// Returns each different answer, in the order that they came.
export async function readUntilPaid(world: World, closeID: string, release: () => void) {
  const goods = new Map<string, Awaited<ReturnType<World['goods']>>>();
  const rewards = new Map<string, Awaited<ReturnType<World['scan']>>>();

  const deadline = performance.now() + 1500;
  let isPaid = false;
  let isDone = false;

  while (!isDone && performance.now() < deadline) {
    isDone = isPaid;

    const [opened, held, paid] = await Promise.all([world.read(), world.goods(), world.scan()]);

    goods.set(JSON.stringify(held), held);
    rewards.set(JSON.stringify(paid), paid);

    isPaid = opened.news.settledID === closeID;

    release();
  }

  return { goods: [...goods.values()], rewards: [...rewards.values()] };
}
