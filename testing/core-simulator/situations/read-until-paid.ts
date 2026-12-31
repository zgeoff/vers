import type { World } from '../start-world';

// Lets the payment go on after one round of reads, and reads until a whole round comes after it.
// One read follows another, so a payment in two parts shows as a read that lacks the other part.
export async function readUntilPaid(world: World, closeID: string, release: () => void) {
  const goods = new Map<string, Awaited<ReturnType<World['goods']>>>();
  const rewards = new Map<string, Awaited<ReturnType<World['scan']>>>();

  let rewardsAfterGoods: Awaited<ReturnType<World['scan']>> | undefined;
  let goodsAfterRewards: Awaited<ReturnType<World['goods']>> | undefined;
  const deadline = performance.now() + 1500;
  let isPaid = false;
  let isDone = false;

  while (!isDone && performance.now() < deadline) {
    isDone = isPaid;

    const held = await world.goods();
    const paid = await world.scan();
    const heldNext = await world.goods();
    const opened = await world.read();

    goods.set(JSON.stringify(held), held);
    goods.set(JSON.stringify(heldNext), heldNext);
    rewards.set(JSON.stringify(paid), paid);

    // the first round's goods and rewards are the ones before the payment
    if (JSON.stringify(held) !== [...goods.keys()][0]) {
      rewardsAfterGoods ??= paid;
    }

    if (JSON.stringify(paid) !== [...rewards.keys()][0]) {
      goodsAfterRewards ??= heldNext;
    }

    isPaid = opened.news.settledID === closeID;

    release();
  }

  return {
    goods: [...goods.values()],
    rewards: [...rewards.values()],
    rewardsAfterGoods,
    goodsAfterRewards,
  };
}
