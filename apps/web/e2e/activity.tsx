import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Button } from '@vers/design-system';
import { createDevice, createMemoryPlayStore } from '@vers/device';
import { ignoreRejection, systemClock } from '@zgeoff/std';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityContext } from '../src/features/avatars/activity';
import type { Progress } from '../src/features/avatars/activity';
import { createGameClient } from '../src/fight/create-game-client';
import type { FightFrame } from '../src/fight/types';
import { mountPreview } from '../src/mount-preview';
import { ScreenLayout } from '../src/shared/screen-layout';
import { ScreenProvider, screens } from '../src/shared/screens.generated';
import { createFeatureMemory } from '../src/shared/use-feature';
import { createSubscription, isCurrent, post, subscribeOnline, visit } from './activity-request';
import { checkClose, createActivityRules, readClose } from './create-activity-rules';
import { SaleConfirmation, createSaleHandler } from './sale-confirmation';
import type { SaleScope } from './sale-confirmation';
import { trackVisibility } from './track-visibility';
import { useDeviceSleep } from './use-device-sleep';

let draw: ((frame: FightFrame) => void) | undefined;
const accountID = 'activity';
const store = createMemoryPlayStore();
let terminal: FightFrame | undefined;
let savedClose: Awaited<ReturnType<typeof readClose>> | undefined;
let failedSave = false;
let connected = true;
let refreshDelivery: (() => void) | undefined;

async function reconnect() {
  connected = true;

  await device.askForNews();
}

const game = createGameClient(location.origin, (request) => {
  if (!connected) {
    throw new Error('Disconnected');
  }

  request.headers.set('x-activity-visit', visit);

  return fetch(request, { credentials: 'same-origin' });
});

const rulesFiles = createActivityRules(game, (frame) => {
  terminal = frame;
});

let tracked: { entryID: string; xp: number } | undefined;
let now = 1_700_000_000_002;
let ready = createSubscription();

const deviceOptions: Parameters<typeof createDevice>[0] = {
  store,
  game,
  rulesFiles,
  session: {
    readSession: () => Promise.resolve({ accountID, deviceID: 'one', isCurrent }),
  },
  clock: {
    now: () => now,
    schedule: systemClock.schedule,
    sleep: systemClock.sleep,
  },
  writer: { runAsWriter: (_signal, run) => run() },
  wakes: {
    subscribe: (wake) => {
      ready.resolve();

      return subscribeOnline(wake, () => connected);
    },
  },
  app: {
    requestUpdate: () => {
      throw new Error('Update needed');
    },
  },
  faults: {
    recordFault: (fault) => {
      if (fault.kind === 'cannot-save') {
        failedSave = true;
        terminal = undefined;

        return;
      }

      throw new Error(fault.kind);
    },
  },
  screens: {
    publishFrame: (_, snapshot) =>
      draw?.({
        ...snapshot,
        wave: snapshot.wave + 1,
        life: (snapshot.fighters[0]?.lifeMilli ?? 0) / 1000,
        end: 'running',
        cause: null,
      }),
    publishStatus: () => {},
    publishChange: (id) => {
      if (terminal) {
        const candidate = terminal;

        ignoreRejection(
          (async () => {
            const saved = await readClose(store, id, candidate);

            if (saved && terminal === candidate) {
              savedClose = saved;
              terminal = undefined;
            }
          })(),
          'Only a matching committed close can end the fight.',
        );
      }

      refreshDelivery?.();
    },
  },
};

let device = createDevice(deviceOptions);

let controller = new AbortController();

let running = device.run(controller.signal);

async function stop() {
  await visibility.flush();

  controller.abort();

  await running;
}

async function restart() {
  await stop();

  ready = createSubscription();

  controller = new AbortController();

  device = createDevice(deviceOptions);

  client.clear();

  running = device.run(controller.signal);

  await ready.promise;

  visibility.resume();

  await visibility.flush();
}

await ready.promise;

const created = await game.createAvatar({
  requestID: crypto.randomUUID(),
  way: 'trade',
  name: 'Sage',
});

if (created.kind !== 'answered' || created.value.kind !== 'created') {
  throw new Error('Avatar unavailable');
}

const avatarID = created.value.avatar.avatarID;
const avatarName = created.value.avatar.name;

const choice = await device.chooseAvatar(avatarID);

if (choice.kind !== 'chosen') {
  throw new Error(choice.reason);
}

const visibility = trackVisibility({
  avatarID,
  store,
  current: () => (controller.signal.aborted ? undefined : device),
  time: () => now,
});

let confirmation: SaleScope | undefined;

function setConfirmation(scope: SaleScope | undefined) {
  confirmation = scope;
}

const host: ComponentProps<typeof ScreenProvider>['value'] = {
  avatarID,
  retained: createFeatureMemory(),
  hostID: JSON.stringify([crypto.randomUUID(), accountID]),
  get connected() {
    return connected;
  },
  async call(input) {
    try {
      return await post('/api/features/call', [input]);
    } catch {
      return { kind: 'unknown' };
    }
  },
  askForNews: () => {
    ignoreRejection(device.askForNews(), 'The next device wake checks again');
  },
  payWithYes: createSaleHandler(
    () => confirmation,
    avatarID,
    () => connected,
  ),
};

async function fight(
  show: (frame: FightFrame) => void,
  checkSleep: () => Promise<number>,
  disconnect: boolean,
) {
  if (failedSave) {
    failedSave = false;

    await restart();
  }

  const retained = await store.readAvatar(avatarID);

  if (!retained?.play.openStage) {
    const result = await device.startStage({
      avatarID,
      run: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' },
      leavesStageID: null,
    });

    if (result.kind !== 'written') {
      throw new Error(result.reason);
    }
  }

  const row = await store.readAvatar(avatarID);

  if (!row?.play.openStage) {
    throw new Error('Missing fight');
  }

  now = Math.max(now, row.play.playedUntilMs);

  draw = (frame) => {
    if (disconnect) {
      connected = false;
    }

    show(frame);
  };

  try {
    while (isCurrent()) {
      if (failedSave) {
        throw new Error('Cannot save fight');
      }

      await systemClock.sleep(100);

      if (savedClose) {
        const saved = savedClose;

        checkClose(saved, row.play.openStage);

        tracked = saved.close;

        return saved;
      }

      await checkSleep();

      await visibility.flush();

      // Advance only one preview tick even after sleep or a suspended browser tab.
      if (!terminal && !failedSave) {
        now += 100;
      }
    }

    throw new Error('Fight interrupted');
  } finally {
    draw = undefined;
  }
}

const JourneyContext = createContext<ReactNode>(null);

interface JourneyProps {
  children: ReactNode;
}

function useJourney() {
  const [hold, setHold] = useState(false);
  const [disconnect, setDisconnect] = useState(true);
  const sleep = useDeviceSleep(stop, restart);
  const [shop, setShop] = useState(false);
  const [frame, setFrame] = useState<FightFrame>();
  const [state, setState] = useState<Progress>('ready');
  const [gear, setGear] = useState<ReadonlyArray<{ id: string; base: string }>>([]);
  const [ledger, setLedger] = useState({ xp: 0, items: 0, gold: 0 });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const update = useCallback(async () => {
    const row = await store.readAvatar(avatarID);

    const closes = row?.summary.closes;
    const close = closes?.at(-1);

    if (!tracked || !closes || closes.length > 1 || (close && close.entryID !== tracked.entryID)) {
      throw new Error('Expected one close');
    }

    let status = close?.state;

    if (status && status !== 'paid') {
      setState(status);

      return status;
    }

    if (connected) {
      const rewards = await game.readRewards({ avatarID, cursor: null });
      const goods = await game.readGoods({ avatarID, afterID: null });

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

      if (!close && row?.sent.news?.settledID === tracked.entryID) {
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
  }, []);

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

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true);

    try {
      setFailed(false);

      await action();

      if (state === 'paid') {
        await update();
      } else {
        refreshDelivery?.();
      }
    } catch {
      if (failedSave) {
        setState('paused');
      } else if (!tracked) {
        setState('ready');
      }

      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const act = (action: () => Promise<void>) => () => {
    ignoreRejection(runAction(action), 'Action failures are shown in Activity');
  };

  return (
    <div className="preview-column">
      <ScreenProvider value={host}>
        {shop ? (
          <ScreenLayout title="Shop">
            <SaleConfirmation
              avatarName={avatarName}
              gear={gear}
              avatarID={avatarID}
              onScope={setConfirmation}
            >
              <nav style={{ marginBottom: '1rem' }}>
                <Button
                  onClick={act(() => {
                    setShop(false);

                    return Promise.resolve();
                  })}
                >
                  Back to Activity
                </Button>
              </nav>
              <screens.shop.Page />
            </SaleConfirmation>
          </ScreenLayout>
        ) : (
          <ActivityContext
            value={{
              frame,
              state,
              ...ledger,
              children: (
                <>
                  {failed && (
                    <p role="alert">
                      {state === 'paused'
                        ? 'Retry saving this fight on your device.'
                        : 'Could not check progress. Reconnect to check again.'}
                    </p>
                  )}
                  {!frame && <a href="/activity?sample">Watch sample defeat</a>}
                  {state === 'ready' && (
                    <label>
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={hold}
                        onChange={(event) => {
                          setHold(event.currentTarget.checked);
                        }}
                      />
                      Hold proof for testing
                    </label>
                  )}
                  {state === 'ready' && (
                    <label>
                      <input
                        type="checkbox"
                        checked={disconnect}
                        onChange={(event) => {
                          setDisconnect(event.currentTarget.checked);
                        }}
                      />
                      Disconnect during fight
                    </label>
                  )}
                  {(state === 'ready' || state === 'paused') && (
                    <Button
                      disabled={busy}
                      onClick={act(async () => {
                        if (!hold && !failedSave) {
                          await post('/resume', null);
                        }

                        setState('running');

                        const result = await fight(setFrame, sleep.check, disconnect);

                        setFrame(result.frame);
                        setState(result.close.state);
                      })}
                    >
                      {state === 'paused' ? 'Retry save' : 'Start fight'}
                    </Button>
                  )}
                  {state === 'running' && sleep.control}
                  {state === 'paid' && ledger.items === 1 && <p>Rusty Sword ready to sell</p>}
                  {state === 'paid' && ledger.gold > 0 && <p>Rusty Sword sold</p>}
                  {frame && state !== 'running' && state !== 'paused' && (
                    <Button disabled={busy} onClick={act(restart)}>
                      Restart device
                    </Button>
                  )}
                  {state === 'unsent' && (
                    <Button disabled={busy} onClick={act(reconnect)}>
                      Reconnect
                    </Button>
                  )}
                  {state === 'stored' && hold && (
                    <Button
                      disabled={busy}
                      onClick={act(async () => {
                        await post('/resume', null);

                        setHold(false);

                        await device.askForNews();
                      })}
                    >
                      Resume proof
                    </Button>
                  )}
                  {state === 'paid' && (
                    <Button
                      disabled={busy}
                      onClick={() => {
                        setShop(true);
                      }}
                    >
                      Shop
                    </Button>
                  )}
                </>
              ),
            }}
          >
            <screens.avatars.Page />
          </ActivityContext>
        )}
      </ScreenProvider>
    </div>
  );
}

function Journey(props: JourneyProps) {
  const content = useJourney();

  return <JourneyContext value={content}>{props.children}</JourneyContext>;
}

const client = new QueryClient();

function CurrentActivity() {
  return useContext(JourneyContext);
}

mountPreview(CurrentActivity, 'Sage · Test avatar', (props) => (
  <QueryClientProvider client={client}>
    <Journey>{props.children}</Journey>
  </QueryClientProvider>
));
