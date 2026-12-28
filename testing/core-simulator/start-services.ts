import { spyOn } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PlayPorts } from '@vers/device';
import type { createLedger } from '@vers/ledger';
import type { Boot, Listening, Settings } from '@vers/link-http';
import type * as Link from '@vers/link-http';
import type { Proof } from '@vers/play/contract';
import { startTestSigner } from '@vers/test-signer';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { z } from 'zod';
import { observeShop } from './observe-shop';
import { observeTransactions } from './src/observe-transactions.ts';
import type { Controls } from './start-world';

type Batches = ReturnType<typeof observeTransactions>;

export async function startServices(
  clock: PlayPorts['clock'],
  random: (size: number) => Uint8Array,
  running: Array<{ stop: () => void | Promise<void> }>,
  controls: Controls,
) {
  let reports: ReturnType<typeof createReports> | undefined;

  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const pub = await exportSPKI(keys.publicKey);

  const signer = await startTestSigner({
    callsToGame: { readAccountID: (id) => lookup(id) },
    clock,
    port: 0,
    gameKeys: [pub],
  });

  running.push(signer);

  const features = await generateKeyPair('Ed25519', { extractable: true });
  const featureKey = await exportPKCS8(features.privateKey);

  const services = {
    game: [pub],
    features: [await exportSPKI(features.publicKey)],
    accounts: [pub],
    operator: [],
    release: [],
    publisher: [],
  };

  const base = {
    release: 'test',
    file: ':memory:',
    port: 0,
    threads: 1,
    fightsAtOnce: 1,
    root: new Uint8Array(32).fill(9),
    signingKey: await exportPKCS8(keys.privateKey),
    publicKeys: { services, ...signer.publicKeys },
  };

  const folder = await mkdtemp(join(tmpdir(), 'vers-simulator-'));

  running.push({ stop: () => rm(folder, { recursive: true, force: true }) });

  const sqlite = await import('@vers/sqlite-bun');

  const open = sqlite.openBunEngine;

  type Service = Settings['service'];

  const remaining = new Map<Service, number>();
  const restart = new Map<Service, () => Promise<void>>();

  const restarts: Array<Service> = [];
  let interrupted: Service | undefined;

  const recover = async () => {
    if (!interrupted) {
      return;
    }

    const service = interrupted;
    const launch = restart.get(service);

    assert.ok(launch);

    await launch();

    restarts.push(service);

    interrupted = undefined;
  };

  const pending = { keys: new Set<() => void>(), replay: new Set<() => void>() };

  const callPeer = async <T extends { kind: string }>(
    service: 'keys' | 'replay',
    send: () => Promise<T>,
    closeID?: string,
  ) => {
    const dropped = Promise.withResolvers<{ kind: 'unknown' }>();

    const drop = () => {
      dropped.resolve({ kind: 'unknown' });
    };

    pending[service].add(drop);

    try {
      const reply = async () => {
        const answer = await send();

        if (closeID !== undefined && pending[service].has(drop)) {
          await controls.beforeCloseReply?.(service, closeID, answer.kind);
        }

        return answer;
      };

      return await Promise.race([reply(), dropped.promise]);
    } finally {
      pending[service].delete(drop);
    }
  };

  const kill = async (service: Service, saves: number) => {
    if (saves && service !== 'keys' && service !== 'replay') {
      remaining.set(service, saves);

      return;
    }

    if (service === 'keys' || service === 'replay') {
      for (const drop of pending[service]) {
        drop();
      }
    }

    interrupted = service;

    await recover();
  };

  const start = async (
    service: Settings['service'],
    source: Promise<{
      main: (boot: Boot, random?: (size: number) => Uint8Array) => Listening | Promise<Listening>;
    }>,
    urls: Settings['urls'] = {},
  ) => {
    const entry = await source;

    const boot: Boot = {
      clock,
      hostname: '127.0.0.1',
      settings: {
        ...base,
        file: join(folder, `${service}.db`),
        service,
        urls,
        signingKey: service === 'features' ? featureKey : base.signingKey,
      },
    };

    if (service === 'features') {
      const link = await import('@vers/link-http');

      reports = createReports(boot, link);
    }

    const sourceRandom = service === 'game' ? random : undefined;

    const launch = async (port: number) => {
      const file = boot.settings.file;

      const spy = spyOn(sqlite, 'openBunEngine').mockImplementation((path) => {
        const engine = open(path);

        if (path !== file) {
          return engine;
        }

        let dirty = false;

        return {
          ...engine,
          all(sql, values) {
            if (sql === 'BEGIN IMMEDIATE') {
              dirty = false;
            }

            if (/^(?:insert|update|delete|replace) /iu.test(sql)) {
              const result = engine.all(sql, values);

              dirty ||= Boolean(engine.all('SELECT changes() AS changed', [])[0]?.['changed']);

              return result;
            }

            const count = remaining.get(service);

            if (dirty && sql === 'COMMIT' && count !== undefined && count > 0) {
              if (count === 1) {
                remaining.delete(service);

                interrupted = service;
                throw new Error('Interrupted simulator save');
              }

              remaining.set(service, count - 1);
            }

            return engine.all(sql, values);
          },
        };
      });

      try {
        const main = () =>
          Promise.resolve(
            entry.main({ ...boot, settings: { ...boot.settings, port } }, sourceRandom),
          );

        return await (service === 'game' ? observeGame(main) : main());
      } finally {
        spy.mockRestore();
      }
    };

    let listener = await launch(0);

    running.push({ stop: () => listener.stop() });

    restart.set(service, async () => {
      const port = Number(listener.url.port);

      await listener.stop();

      listener = await launch(port);

      const response = await fetch(new URL('/health', listener.url), { redirect: 'error' });

      assert.equal(response.status, 200);
    });

    assert.equal(listener.url.hostname, '127.0.0.1');

    const health = await fetch(new URL('/health', listener.url), { redirect: 'error' });

    assert.equal(health.status, 200, service);

    return listener.url.origin;
  };

  await start('accounts', import('@vers/service-accounts'));

  const KEYS_URL = await start('keys', import('@vers/service-keys'));
  const REPLAY_URL = await start('replay', import('@vers/service-replay'));
  const storage = await import('@vers/ledger');

  const create = storage.createLedger;
  const batches: Batches = [];

  const cleared = new Set<string>();

  const clears: Array<{ avatarID: string; closeID: string; place: number | null }> = [];

  const approvals = new Map<string, unknown>();

  const proofs = new Map<
    string,
    { proof: Extract<Proof, { kind: 'proved' }>; priorXP: number; role: string }
  >();

  const play = await import('@vers/play');

  const startGame = play.startGame;

  const observeGame = async (main: () => Promise<Listening>) => {
    const spy = spyOn(storage, 'createLedger').mockImplementation((file, ...args) => {
      const ledger = create(file, ...args);

      observeClears(file, proofs, clears, cleared);
      observeTransactions(file, ledger, batches);
      observeShop(file, ledger, batches, { approvals, clock });

      return ledger;
    });

    const observe = spyOn(play, 'startGame').mockImplementation((parts) =>
      startGame({
        ...parts,
        keys: {
          readStageKey: (avatar, id) =>
            callPeer('keys', () => parts.keys.readStageKey(avatar, id), id),
          readCraftKey: (...args) => callPeer('keys', () => parts.keys.readCraftKey(...args)),
          readNodeKey: (...args) => callPeer('keys', () => parts.keys.readNodeKey(...args)),
        },
        replay: {
          ...parts.replay,
          playChains: (...args) => callPeer('replay', () => parts.replay.playChains(...args)),
          async play(fight) {
            const closeID = fight.entry.role === 'closes' ? fight.entry.id : undefined;
            const playFight = () => callPeer('replay', () => parts.replay.play(fight), closeID);

            const proof = controls.replay
              ? await controls.replay(fight, playFight)
              : await playFight();

            if (proof.kind === 'proved') {
              proofs.set(
                fight.entry.id,
                structuredClone({
                  proof,
                  priorXP: fight.settled.xp,
                  role: fight.entry.role,
                }),
              );
            }

            return proof;
          },
        },
      }),
    );

    try {
      return await main();
    } finally {
      observe.mockRestore();
      spy.mockRestore();
    }
  };

  const GAME_URL = await start('game', import('@vers/service-game'), {
    KEYS_URL,
    REPLAY_URL,
    ACCOUNTS_URL: signer.url,
  });

  const link = await import('@vers/link-http');

  const lookup = link.createPeerCall(
    {
      clock,
      hostname: '127.0.0.1',
      settings: { ...base, service: 'accounts', urls: { GAME_URL } },
    },
    'game',
    'readAccountID',
  );

  const origin = await start('features', import('@vers/service-features'), { GAME_URL });

  const session = signer.startSession('simulator');

  assert.ok(reports);

  return {
    kill,
    recover,
    restarts,
    interrupted: () => Boolean(interrupted),
    GAME_URL,
    session,
    signer,
    origin,
    approvals,
    proofs,
    reports,
    batches,
    clears,
  };
}

function createReports(boot: Boot, link: typeof Link) {
  return link.createPeerCall(boot, 'game', 'readReports');
}

interface GameFile {
  run: Parameters<typeof createLedger>[0]['run'];
}

function observeClears(
  file: GameFile,
  proofs: ReadonlyMap<string, { role: string }>,
  clears: Array<{ avatarID: string; closeID: string; place: number | null }>,
  cleared: Set<string>,
) {
  const run = file.run.bind(file);

  file.run = (work) => {
    const updates: Array<{ avatarID: string; closeID: string }> = [];
    const nodes: Array<{ owner: string; id: string }> = [];

    const answer = run((tx) =>
      work({
        all(query) {
          const statement = query.compile();

          if (statement.sql.startsWith('update "play_avatars" set "settled_entry_id"')) {
            const [closeID] = statement.parameters;
            const avatarID = statement.parameters.at(-1);

            assert.ok(typeof closeID === 'string' && typeof avatarID === 'string');

            if (proofs.get(closeID)?.role === 'closes') {
              updates.push({ avatarID, closeID });
            }
          }

          if (statement.sql.startsWith('insert into "play_records"')) {
            const [owner, kind, id, value] = statement.parameters;

            assert.ok(typeof owner === 'string' && kind === 'node' && typeof value === 'string');

            const node = z.object({ isCleared: z.boolean().optional() }).parse(JSON.parse(value));

            if (typeof id === 'string' && node.isCleared === true) {
              nodes.push({ owner, id });
            }
          }

          return tx.all(query);
        },
      }),
    );

    for (const update of updates) {
      const avatarID = update.avatarID;
      const closeID = update.closeID;

      const fresh = nodes.filter(
        (node) => node.owner === avatarID && !cleared.has(`${node.owner}/${node.id}`),
      );

      if (fresh.length === 0) {
        clears.push({ avatarID, closeID, place: null });
      }

      for (const node of fresh) {
        clears.push({ avatarID, closeID, place: Number(node.id.split('_')[0]) });
        cleared.add(`${node.owner}/${node.id}`);
      }
    }

    return answer;
  };
}
