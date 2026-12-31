import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Button } from '@vers/design-system';
import { createDevice, createMemoryPlayStore } from '@vers/device';
import { createFeatureClient, createGameClient } from '@vers/device-http';
import { createFeatureMemory } from '@vers/game-client/feature-host';
import { ScreenLayout } from '@vers/game-client/layout';
import { ScreenProvider, screens } from '@vers/game-client/screens';
import { statNames } from '@vers/stats/names';
import { ignoreRejection, systemClock } from '@zgeoff/std';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Activity, ActivityContext } from '../src/fight/activity';
import type { FightFrame } from '../src/fight/types';
import { mountPreview } from '../src/mount-preview';
import {
  createSubscription,
  isCurrent,
  post,
  requestVisit,
  subscribeOnline,
  useVisitStatus,
} from './activity-request';
import { checkClose, createActivityRules, readClose } from './create-activity-rules';
import { SaleConfirmation, createSaleHandler } from './sale-confirmation';
import type { SaleScope } from './sale-confirmation';
import { trackVisibility } from './track-visibility';
import { refreshProgress, useActivityProgress } from './use-activity-progress';
import { useDeviceSleep } from './use-device-sleep';

let draw: ((frame: FightFrame) => void) | undefined;
const accountID = 'activity';
const store = createMemoryPlayStore();
let terminal: FightFrame | undefined;
let savedClose: Awaited<ReturnType<typeof readClose>> | undefined;
let failedSave = false;
let connected = true;
let wakeDevice: (() => void) | undefined;
let needsProof = false;
let releasing: Promise<void> | undefined;

async function resumeProof() {
  try {
    await post('/resume', null);

    needsProof = false;
    wakeDevice?.();
  } finally {
    releasing = undefined;
  }
}

function startProof() {
  needsProof = true;
  releasing ??= resumeProof();

  ignoreRejection(releasing, 'Retry on reconnect.');
}

async function reconnect() {
  connected = true;

  if (needsProof) {
    releasing ??= resumeProof();

    await releasing;
  } else {
    wakeDevice?.();
  }
}

const gameOptions = { url: `${location.origin}/api/game`, statNames, clock: systemClock };

// checks the visit even while the player has the device disconnected
const visitGame = createGameClient({ ...gameOptions, send: requestVisit });

const game = createGameClient({
  ...gameOptions,
  send: (request) =>
    connected ? requestVisit(request) : Promise.reject(new Error('Disconnected')),
});

const features = createFeatureClient({
  url: `${location.origin}/api/features`,
  clock: systemClock,
  send: requestVisit,
});

const rulesFiles = createActivityRules(game, (frame) => {
  terminal = frame;
});

let tracked: { entryID: string; xp: number } | undefined;
let now = 1_700_000_000_002;
let ready = createSubscription();

const deviceOptions: Parameters<typeof createDevice>[0] = {
  store,
  openGame: () => game,
  rulesFiles,
  session: {
    readSession: () => Promise.resolve({ accountID, deviceID: 'one', isCurrent }),
  },
  clock: {
    now: () => now,
    schedule: systemClock.schedule,
    sleep: systemClock.sleep,
  },
  writer: { runAsWriter: (_signal, run) => run(), runIfFree: () => Promise.resolve(false) },
  wakes: {
    subscribe: (wake) => {
      wakeDevice = wake;

      ready.resolve();

      return subscribeOnline(
        () => {
          ignoreRejection(reconnect(), 'The visitor can reconnect again.');
        },
        () => connected,
      );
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
    publishFrame: (_, shown) =>
      draw?.({
        ...shown.frame,
        life: (shown.frame.fighters[0]?.lifeMilli ?? 0) / 1000,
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

      refreshProgress();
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

let salePending: Promise<unknown> | undefined;

const host: ComponentProps<typeof ScreenProvider>['value'] = {
  avatarID,
  retained: createFeatureMemory(),
  hostID: JSON.stringify([crypto.randomUUID(), accountID]),
  get connected() {
    return connected;
  },
  async call(sent) {
    const response = features.call(sent);
    const isSale = sent.feature === 'shop' && sent.name === 'sell';

    if (isSale) {
      salePending = response;
    }

    const answer = await response;

    if (isSale) {
      salePending = undefined;
    }

    return answer.kind === 'answered' ? answer.value : { kind: 'unknown' };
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
  checkSleep: () => Promise<void>,
  disconnect: boolean,
) {
  if (failedSave) {
    await restart();

    failedSave = false;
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

      try {
        await checkSleep();

        await visibility.flush();
      } catch {
        failedSave = true;
        throw new Error('Cannot save visibility');
      }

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

const progressOptions = {
  store,
  game,
  avatarID,
  current: () => tracked,
  connected: () => connected,
};

function useJourney() {
  const [hold, setHold] = useState(false);
  const [disconnect, setDisconnect] = useState(true);
  const sleep = useDeviceSleep(() => visibility.flush(), restart);
  const [shop, setShop] = useState(false);
  const [frame, setFrame] = useState<FightFrame>();
  const [busy, setBusy] = useState(false);
  const progress = useActivityProgress(progressOptions);

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true);

    try {
      progress.setFailed(false);

      await action();

      if (progress.state === 'paid') {
        await progress.update();
      } else {
        refreshProgress();
      }
    } catch {
      if (failedSave) {
        progress.setState('paused');
      } else if (!tracked) {
        progress.setState('ready');
      }

      progress.setFailed(true);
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
              gear={progress.gear}
              avatarID={avatarID}
              onScope={setConfirmation}
            >
              <nav style={{ marginBottom: '1rem' }}>
                <Button
                  onClick={act(async () => {
                    setShop(false);

                    await Promise.allSettled([salePending]);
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
              state: progress.state,
              ...progress.ledger,
              children: (
                <>
                  {progress.failed && (
                    <p role="alert">
                      {progress.state === 'paused'
                        ? 'Retry saving this fight on your device.'
                        : 'Could not check progress. Reconnect to check again.'}
                    </p>
                  )}
                  {!frame && <a href="/activity?sample">Watch sample defeat</a>}
                  {progress.state === 'ready' && (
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
                  {progress.state === 'ready' && (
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
                  {(progress.state === 'ready' || progress.state === 'paused') && (
                    <Button
                      disabled={busy}
                      onClick={act(async () => {
                        if (!hold && !failedSave) {
                          startProof();
                        }

                        progress.setState('running');

                        const result = await fight(setFrame, sleep.check, disconnect);

                        setFrame(result.frame);

                        progress.setState(result.close.state);
                      })}
                    >
                      {progress.state === 'paused' ? 'Retry save' : 'Start fight'}
                    </Button>
                  )}
                  {progress.state === 'running' && sleep.control}
                  {progress.state === 'paid' && progress.ledger.items === 1 && (
                    <p>Rusty Sword ready to sell</p>
                  )}
                  {progress.state === 'paid' && progress.ledger.gold > 0 && <p>Rusty Sword sold</p>}
                  {frame && progress.state !== 'running' && progress.state !== 'paused' && (
                    <Button disabled={busy} onClick={act(restart)}>
                      Restart device
                    </Button>
                  )}
                  {progress.state === 'unsent' && (
                    <Button disabled={busy} onClick={act(reconnect)}>
                      Reconnect
                    </Button>
                  )}
                  {progress.state === 'stored' && hold && (
                    <Button
                      disabled={busy}
                      onClick={act(async () => {
                        await post('/resume', null);

                        setHold(false);
                        wakeDevice?.();
                      })}
                    >
                      Resume proof
                    </Button>
                  )}
                  {progress.state === 'paid' && (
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
            <Activity />
          </ActivityContext>
        )}
      </ScreenProvider>
    </div>
  );
}

function Journey(props: JourneyProps) {
  const content = useJourney();
  const [ended, setEnded] = useState(!isCurrent());
  const binding = useVisitStatus(avatarID, visitGame);

  useEffect(() => {
    const expire = () => {
      controller.abort();

      setEnded(true);
    };

    globalThis.addEventListener('activity-ended', expire);

    return () => {
      globalThis.removeEventListener('activity-ended', expire);
    };
  }, []);

  if (ended) {
    return (
      <p role="alert">
        This disposable visit ended. <a href="/activity">Start fresh</a>
      </p>
    );
  }

  if (binding.status === 'checking') {
    return <output>Checking visit…</output>;
  }

  if (binding.status === 'offline') {
    return (
      <button
        type="button"
        onClick={() => {
          binding.checkVisit();
        }}
      >
        Retry connection
      </button>
    );
  }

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
