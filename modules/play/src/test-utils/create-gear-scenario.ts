import { onTestFinished } from 'bun:test';
import assert from 'node:assert/strict';
import { buildEntry, buildStep } from '@vers/chain';
import type { Entry } from '@vers/chain';
import type { Item } from '@vers/item';
import type { SentWearFact } from '@vers/rules';
import { hashReadFact } from '@vers/rules/contract';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createAvatar } from '../create-avatar';
import { deleteAvatar } from '../delete-avatar';
import { deliver } from '../deliver';
import { readRecords } from '../delivery/read-records';
import { prepareGear } from '../gear/prepare-gear';
import { readInUse } from '../gear/read-in-use';
import { returnGear } from '../gear/return-gear';
import { createSignInNumber, openAvatar, readWriter } from '../open-avatar';
import { takeDevice } from '../sign-in/take-device';
import { gameShape } from '../tables';
import type { ChainLink, GearRight } from '../types';
import { seedLostRights } from './seed-lost-rights';
import { seedSettledPlay } from './seed-settled-play';

type Written = Pick<Entry, 'facts' | 'kind' | 'role'> &
  Partial<Pick<Entry, 'body' | 'playedMs' | 'previousID' | 'stated'>>;

// One avatar on a phone, with a ledger that holds a sword and a vest.
export function createGearScenario() {
  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, gameShape);

  assert.ok(opened.kind === 'opened');

  const file = opened.file;

  onTestFinished(() => {
    file.close();
  });

  const player = { accountID: 'ada', sessionID: null };
  const clock = { nowMs: 42 };

  const items = new Map([buildItem('sword', 'weapon'), buildItem('vest', 'body-armour')]);

  const ledger = {
    readRight: (_avatarID: string, itemID: string) => {
      const item = items.get(itemID);

      return item ? { item, lentBy: null } : null;
    },
  };

  const limit: { dayMs: number | null } = { dayMs: null };

  const ports = {
    ledger,
    dayLimitMs: null,
    now: () => clock.nowMs,
    random: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
    admit: () => null,
    readNews: () => ({ versions: [], marks: [], askAgainMs: null }),
    readVersion: (number: number) => ({
      number,
      fileHash: 'file',
      contentVersion: 'map',
      lowestAppNumber: 1,
      goodForMs: 1,
    }),
  };

  const signIn = (deviceID: string) =>
    file.run((tx) => {
      const observed = readWriter(tx, player)?.sign_in_number ?? 0;
      const ticket = createSignInNumber(tx, player, observed, clock.nowMs);

      return takeDevice(
        tx,
        player,
        { ...ticket, deviceID, histories: [] },
        { ...ports, observed: readWriter(tx, player)?.sign_in_number ?? 0 },
      );
    });

  const made = file.run((tx) =>
    createAvatar(
      tx,
      player,
      { requestID: 'one', name: 'Karnak', way: 'self-found' },
      { ...ports, addAvatar: () => {} },
    ),
  );

  assert.ok(made.kind === 'created');

  const avatarID = made.avatar.avatarID;

  const open = (deviceID = 'phone') => {
    const answer = file.run((tx) =>
      openAvatar(tx, player, { avatarID, deviceID, unsentIDs: [] }, ports),
    );

    assert.ok(answer.kind === 'opened');

    return answer;
  };

  signIn('phone');

  const first = open();
  let tipEntryID: string | null = null;
  let tipID: string | null = null;

  const buildInput = (right: GearRight, deviceID: string, historyID: string) => ({
    ...right,
    avatarID,
    deviceID,
    historyID,
  });

  // writes the next entry of the phone's history, whether or not the game takes it
  const writeEntry = (written: Written): ChainLink & { kind: 'entry' } => {
    const entry = buildEntry({
      body: null,
      previousID: tipEntryID ?? first.historyID,
      stated: { core: null, puts: [], pay: null },
      playedMs: 0,
      ...written,
      avatarID,
      historyID: first.historyID,
      version: 1,
      deviceAtMs: 1,
    });

    tipEntryID = entry.id;

    return { kind: 'entry', entry };
  };

  return {
    avatarID,
    clock,
    engine,
    file,
    items,
    limit,
    open,
    signIn,
    writeEntry,
    historyID: first.historyID,
    prepare: (right: GearRight, deviceID = 'phone', historyID = first.historyID) =>
      file.run((tx) =>
        prepareGear(tx, player, buildInput(right, deviceID, historyID), ports.ledger),
      ),
    giveBack: (right: GearRight, deviceID = 'phone', historyID = first.historyID) =>
      file.run((tx) => returnGear(tx, player, buildInput(right, deviceID, historyID), clock.nowMs)),
    readRecords: (lastStoredID: string | null) =>
      file.run((tx) => readRecords(tx, player, { avatarID, lastStoredID, afterID: null })),
    readUse: (itemIDs: ReadonlyArray<string>) => readInUse(file, itemIDs),
    send: (links: ReadonlyArray<ChainLink>, rights: ReadonlyArray<GearRight> = []) => {
      const reply = file.run((tx) =>
        deliver(
          tx,
          player,
          {
            avatarID,
            links,
            rights,
            deviceID: 'phone',
            historyID: first.historyID,
            afterID: tipID,
            plan: null,
          },
          { ...ports, dayLimitMs: limit.dayMs },
        ),
      );

      tipID = reply.lastStoredID;

      return reply.outcome;
    },

    // writes a choice of gear, which names the fact that the game prepared
    writeWear: (fact: SentWearFact) =>
      writeEntry({
        kind: 'wear',
        role: 'other',
        body: { slot: 'weapon', itemID: fact.id },
        facts: [{ id: `wear:${fact.id}`, hash: hashReadFact(fact) }],
      }),
    writeStep: (
      openEntryID: string,
      previousID: string,
      atMs: number,
    ): Extract<ChainLink, { kind: 'step' }> => ({
      kind: 'step',
      step: buildStep({ openEntryID, previousID, atMs, result: '0'.repeat(64) }),
    }),

    settleAll: (build: Readonly<Record<string, string | null>>) => {
      file.run((tx) => {
        seedSettledPlay(tx, { avatarID, build, nowMs: clock.nowMs });
      });
    },
    loseRights: () => {
      file.run((tx) => {
        seedLostRights(tx, avatarID);
      });
    },
    remove: () =>
      file.run((tx) =>
        deleteAvatar(
          tx,
          player,
          { avatarID, name: 'Karnak' },
          {
            now: ports.now,
            endAvatar: () => {},
            observed: readWriter(tx, player)?.sign_in_number ?? 0,
          },
        ),
      ),
  };
}

function buildItem(id: string, itemClass: string): [string, Item] {
  return [
    id,
    {
      id,
      base: id,
      class: itemClass,
      rarity: 'common',
      slots: 2,
      madeFrom: [],
      baseLines: [{ stat: 'fight/damage', amount: 2000 }],
      affixes: [],
    },
  ];
}
