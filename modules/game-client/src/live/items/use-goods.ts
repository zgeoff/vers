import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DeviceLink, ShownAvatar } from '@vers/device-contract';
import { ignoreRejection } from '@zgeoff/std';
import { useEffect } from 'react';
import { match } from 'ts-pattern';
import { SERVER_KEY } from '../../device/constants';
import { useGameParts } from '../../device/use-game-parts';
import { collectUnsettledCloses } from '../rewards/collect-unsettled-closes';
import type { Goods, OwnedRow } from './types';

interface GoodsRead {
  // the last whole list that the game gave, or null before the first
  readonly goods: Goods | null;

  // the game gave no list the last time that it was asked, and is asked again
  readonly hasFailed: boolean;

  // what the save held when the game was asked
  readonly save: string;
}

const ASK_AGAIN_MS = 10_000;

// Everything that the player owns where this avatar plays, and undefined until the game was asked. It
// asks again after each fight that closes or is paid, and each time the device keeps another item or
// gives one back.
export function useGoods(avatar: ShownAvatar): GoodsRead | undefined {
  const device = useGameParts().device;
  const queryClient = useQueryClient();
  const accountID = avatar.identity.accountID;
  const avatarID = avatar.identity.avatarID;
  const queryKey = [SERVER_KEY, 'readGoods', avatarID];
  const closes = collectUnsettledCloses(avatar).map((close) => close.entryID);
  const kept = avatar.gear.ready.map((item) => item.itemID).toSorted();
  const save = JSON.stringify([closes, kept]);

  const query = useQuery({
    queryKey,
    networkMode: 'always',
    queryFn: async (): Promise<GoodsRead> => {
      const goods = await readGoods(device, accountID, avatarID);

      // the list that the game gave before stays on the page
      const before = queryClient.getQueryData<GoodsRead>(queryKey)?.goods ?? null;

      return { goods: goods ?? before, hasFailed: goods === null, save };
    },

    // the interval asks again, and the page shows what the device keeps meanwhile
    retry: false,
    refetchInterval: (asked) =>
      asked.state.status === 'error' || asked.state.data?.hasFailed === true ? ASK_AGAIN_MS : false,
  });

  const readSave = query.data?.save ?? save;

  useEffect(() => {
    if (readSave !== save) {
      ignoreRejection(
        queryClient.invalidateQueries({ queryKey: [SERVER_KEY, 'readGoods', avatarID] }),
        'the query reports its own failure',
      );
    }
  }, [queryClient, avatarID, readSave, save]);

  return query.isError ? { goods: query.data?.goods ?? null, hasFailed: true, save } : query.data;
}

type GoodsAnswer = Awaited<ReturnType<DeviceLink['server']['readGoods']>>;

// the most items that the game gives in one answer
const PAGE = 500;

async function readGoods(
  device: DeviceLink,
  accountID: string,
  avatarID: string,
): Promise<Goods | null> {
  let gear: ReadonlyArray<OwnedRow> = [];
  let afterID: string | null = null;
  let changeNumber: number | null = null;

  for (;;) {
    const answer: GoodsAnswer = await device.server.readGoods({
      accountID,
      input: { avatarID, afterID },
    });

    const page = pickAnswered(answer);

    if (!page) {
      return null;
    }

    // a fight was paid between two pages, so an item can be on neither
    if (changeNumber !== null && page.account.changeNumber !== changeNumber) {
      gear = [];
      afterID = null;
      changeNumber = null;
      continue;
    }

    const last = page.gear.at(-1);

    gear = [...gear, ...page.gear];

    if (!last || page.gear.length < PAGE) {
      return { account: page.account, gear };
    }

    afterID = last.item.id;
    changeNumber = page.account.changeNumber;
  }
}

function pickAnswered(answer: GoodsAnswer): Goods | null {
  return match(answer)
    .with({ kind: 'answered' }, (answered) => answered.value)
    .with(
      { kind: 'no-answer' },
      { kind: 'not-found' },
      { kind: 'app-outdated' },
      { kind: 'session-expired' },
      () => null,
    )
    .exhaustive();
}
