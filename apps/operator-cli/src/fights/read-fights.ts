import type { SettledFight, ToolCalls } from '@vers/play/contract';

export async function readFights(calls: ToolCalls['fights']): Promise<ReadonlyArray<SettledFight>> {
  const fights: Array<SettledFight> = [];
  let afterID: string | null = null;

  do {
    const page: Awaited<ReturnType<typeof calls.list>> = await calls.list({ afterID });

    fights.push(...page.fights);

    afterID = page.nextID;
  } while (afterID !== null);

  return fights;
}
