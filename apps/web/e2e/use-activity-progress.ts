import type { PlayStore } from '@vers/device';
import { ignoreRejection } from '@zgeoff/std';
import { useCallback, useEffect, useState } from 'react';
import type { Progress } from '../src/features/avatars/activity';
import type { createGameClient } from '../src/fight/create-game-client';

let refreshDelivery: (() => void) | undefined;

export function refreshProgress() {
  refreshDelivery?.();
}

interface Options {
  store: PlayStore;
  game: ReturnType<typeof createGameClient>;
  avatarID: string;
  current: () => { entryID: string; xp: number } | undefined;
  connected: () => boolean;
}

export function useActivityProgress(options: Options) {
  const [state, setState] = useState<Progress>('ready');
  const [gear, setGear] = useState<ReadonlyArray<{ id: string; base: string }>>([]);
  const [ledger, setLedger] = useState({ xp: 0, items: 0, gold: 0 });
  const [failed, setFailed] = useState(false);

  const update = useCallback(async () => {
    const tracked = options.current();

    const row = await options.store.readAvatar(options.avatarID);

    const closes = row?.summary.closes;
    const close = closes?.at(-1);

    if (!tracked || !closes || closes.length > 1 || (close && close.entryID !== tracked.entryID)) {
      throw new Error('Expected one close');
    }

    let status = close?.state;
    const settled = row?.sent.news?.settledID === tracked.entryID;

    if (status && status !== 'paid' && !(status === 'stored' && settled)) {
      setState(status);

      return status;
    }

    if (options.connected()) {
      const rewards = await options.game.readRewards({ avatarID: options.avatarID, cursor: null });
      const goods = await options.game.readGoods({ avatarID: options.avatarID, afterID: null });

      if (
        rewards.kind !== 'answered' ||
        goods.kind !== 'answered' ||
        rewards.value.kind !== 'page'
      ) {
        throw new Error('Missing ledger');
      }

      const rows = rewards.value.rewards;
      const reward = rows.at(0);

      if (
        rows.length > 1 ||
        rewards.value.nextCursor !== null ||
        (reward &&
          (reward.entryID !== tracked.entryID ||
            reward.xp !== tracked.xp ||
            reward.items.length !== 1))
      ) {
        throw new Error('Reward mismatch');
      }

      if (!reward) {
        throw new Error('Missing reward');
      }

      if (settled) {
        status = 'paid';
      }

      const gold = goods.value.account.counts
        .filter((count) => count.name === 'gold')
        .reduce((sum, count) => sum + count.amount, 0);

      setGear(goods.value.gear.map((entry) => entry.item));
      setLedger({ xp: reward.xp, items: goods.value.gear.length, gold });
    }

    if (!status) {
      throw new Error('Missing settled close');
    }

    setState(status);

    return status;
  }, [options]);

  useEffect(() => {
    if (state !== 'unsent' && state !== 'stored') {
      return () => {};
    }

    let pending = false;
    let dirty = false;

    const refresh = async () => {
      if (pending) {
        return;
      }

      pending = true;

      try {
        while (dirty) {
          if (refreshDelivery !== check) {
            break;
          }

          dirty = false;

          const status = await update();

          setFailed(false);

          if (status === 'paid' || status === 'lost') {
            break;
          }
        }
      } catch {
        setFailed(true);
      } finally {
        pending = false;
      }
    };

    const check = () => {
      dirty = true;

      ignoreRejection(refresh(), 'Activity reports reconciliation failures.');
    };

    refreshDelivery = check;

    check();

    return () => {
      refreshDelivery = undefined;
    };
  }, [state, update]);

  return { state, setState, gear, ledger, failed, setFailed, update };
}
