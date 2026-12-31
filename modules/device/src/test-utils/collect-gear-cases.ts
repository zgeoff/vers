import type { WearFact } from '@vers/rules';
import { hashReadFact } from '@vers/rules/contract';
import type { RightUses, SavedRight } from '../gear/types';
import type { PlayStore } from '../types';
import { createStoreScenario } from './create-store-scenario';
import type { PlayStoreCase } from './types';

export function collectGearCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: 'it asks for an item with one right however often, and readies it with its fact',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        await ctx.store.writeRight(ctx.from, { kind: 'ask', itemID: 'sword' });

        const asked = await ctx.store.readRights('a');

        await ctx.store.writeRight(ctx.from, { kind: 'ask', itemID: 'sword' });

        const again = await ctx.store.readRights('a');

        const fact = buildFact('sword', pickRightID(asked));

        await ctx.store.writeRight(ctx.from, { kind: 'answer', fact });

        const reopened = await host.reopen();
        const ready = await reopened.readRights('a');
        const facts = await reopened.readFacts('a', [{ kind: 'wear', id: 'sword' }]);

        host.expect(asked).toStrictEqual([
          {
            rightID: pickRightID(asked),
            itemID: 'sword',
            state: 'asked',
            hash: null,
            lastPosition: null,
          },
        ]);

        host.expect(again).toStrictEqual(asked);

        host
          .expect(ready)
          .toStrictEqual([{ ...asked[0], state: 'ready', hash: hashReadFact(fact) }]);

        host.expect(facts.read({ kind: 'wear', id: 'sword' })).toStrictEqual(fact);
      },
    },
    {
      name: 'it keeps an item that came off until its last use is stored, and then gives it back',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);
        const rightID = await ctx.ready('sword');

        await ctx.writeChoice('one', { usedIDs: [rightID], retiredIDs: [] });
        await ctx.writeChoice('two', { usedIDs: [], retiredIDs: [rightID] });
        await ctx.reply('one', 20);

        const early = await ctx.store.readDueRights('a');
        const refused = await ctx.store.writeRight(ctx.from, { kind: 'return', rightID });

        await ctx.reply('two', 21);

        const due = await ctx.store.readDueRights('a');

        await ctx.store.writeRight(ctx.from, { kind: 'return', rightID });

        const facts = await ctx.store.readFacts('a', [{ kind: 'wear', id: 'sword' }]);

        await ctx.store.writeRight(ctx.from, { kind: 'finish', rightID });

        const returned = await ctx.store.readRights('a');
        const later = await ctx.store.readDueRights('a');

        host.expect(early).toStrictEqual([]);
        host.expect(refused).toStrictEqual({ kind: 'moved' });
        host.expect(due.map((right) => right.rightID)).toStrictEqual([rightID]);
        host.expect(facts.read({ kind: 'wear', id: 'sword' })).toBeUndefined();

        host
          .expect(returned)
          .toStrictEqual([buildRight(rightID, { state: 'returned', lastPosition: 2 })]);

        host.expect(later).toStrictEqual([]);
      },
    },
    {
      name: 'it puts an item back on until its right goes back, and not after',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);
        const rightID = await ctx.ready('sword');

        await ctx.writeChoice('one', { usedIDs: [rightID], retiredIDs: [] });
        await ctx.writeChoice('two', { usedIDs: [], retiredIDs: [rightID] });

        const back = await ctx.writeChoice('three', { usedIDs: [rightID], retiredIDs: [] });
        const worn = await ctx.store.readRights('a');

        await ctx.writeChoice('four', { usedIDs: [], retiredIDs: [rightID] });
        await ctx.reply('four', 21);
        await ctx.store.writeRight(ctx.from, { kind: 'return', rightID });

        const late = await ctx.writeChoice('five', { usedIDs: [rightID], retiredIDs: [] });
        const saved = await ctx.read();

        host.expect(back).toStrictEqual({ kind: 'saved' });

        host
          .expect(worn)
          .toStrictEqual([buildRight(rightID, { state: 'ready', lastPosition: null })]);

        host.expect(late).toStrictEqual({ kind: 'moved' });
        host.expect(saved.play.lastLinkID).toBe('four');
      },
    },
    {
      name: 'it gives a returned right back again after the game went back to a backup',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);
        const rightID = await ctx.ready('sword');

        await ctx.writeChoice('one', { usedIDs: [rightID], retiredIDs: [] });
        await ctx.writeChoice('two', { usedIDs: [], retiredIDs: [rightID] });
        await ctx.reply('two', 20);
        await ctx.store.writeRight(ctx.from, { kind: 'return', rightID });
        await ctx.store.writeRight(ctx.from, { kind: 'finish', rightID });
        await ctx.reply(null, 21, true);

        const unsent = await ctx.store.readDueRights('a');

        await ctx.reply('two', 22);

        const due = await ctx.store.readDueRights('a');

        host.expect(unsent).toStrictEqual([]);

        host
          .expect(due)
          .toStrictEqual([buildRight(rightID, { state: 'returning', lastPosition: 2 })]);
      },
    },
    {
      name: 'it forgets a returned right with the play that used it',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);
        const rightID = await ctx.ready('sword');

        await ctx.writeChoice('one', { usedIDs: [rightID], retiredIDs: [] });
        await ctx.writeChoice('two', { usedIDs: [], retiredIDs: [rightID] });
        await ctx.reply('two', 20);
        await ctx.store.writeRight(ctx.from, { kind: 'return', rightID });
        await ctx.store.writeRight(ctx.from, { kind: 'finish', rightID });
        await ctx.store.removeSent(10);

        const kept = await ctx.store.readRights('a');

        await ctx.store.removeSent(1000);

        const left = await ctx.store.readRights('a');

        host.expect(kept.map((right) => right.state)).toStrictEqual(['returned']);
        host.expect(left).toStrictEqual([]);
      },
    },
    {
      name: 'it goes on with what the avatar wears in another history, and returns the rest',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        await ctx.ready('old');

        const [base] = ctx.signIn.bases;

        if (!base) {
          throw new Error('missing base');
        }

        await ctx.store.writeSignIn({
          ...ctx.signIn,
          signInNumber: 2,
          bases: [
            {
              ...base,
              identity: { ...base.identity, historyID: 'next', historyAfterID: 'one' },
              sent: { ...base.sent, lastStoredID: 'one' },
              play: { ...base.play, lastLinkID: 'one', tipEntryID: 'one' },
              gear: [buildFact('sword', 'worn'), buildFact('vest', 'spare')],
              records: [
                {
                  key: { kind: 'build', id: 'build' },
                  value: { shape: 3, weapon: 'sword', 'body-armour': null, skillID: null },
                },
              ],
            },
          ],
        });

        const rights = await ctx.store.readRights('a');
        const due = await ctx.store.readDueRights('a');

        const facts = await ctx.store.readFacts('a', [
          { kind: 'wear', id: 'sword' },
          { kind: 'wear', id: 'vest' },
          { kind: 'wear', id: 'old' },
        ]);

        host
          .expect(rights)
          .toStrictEqual([
            buildRight('worn', { state: 'ready', lastPosition: null }),
            buildRight('spare', { itemID: 'vest', state: 'returning', lastPosition: 0 }),
          ]);

        host.expect(due.map((right) => right.rightID)).toStrictEqual(['spare']);
        host.expect(facts.read({ kind: 'wear', id: 'sword' })?.kind).toBe('wear');
        host.expect(facts.read({ kind: 'wear', id: 'vest' })).toBeUndefined();
        host.expect(facts.read({ kind: 'wear', id: 'old' })).toBeUndefined();
      },
    },
  ];
}

async function setupTest(store: PlayStore) {
  const scenario = createStoreScenario(store);
  const from = { avatarID: 'a', historyID: 'a' };

  await store.writeSignIn(scenario.signIn);

  return {
    ...scenario,
    from,
    ready: async (itemID: string) => {
      await store.writeRight(from, { kind: 'ask', itemID });

      const rights = await store.readRights('a');

      const rightID = pickRightID(rights);

      await store.writeRight(from, { kind: 'answer', fact: buildFact(itemID, rightID) });

      return rightID;
    },

    // saves one choice that takes rights into use and puts others out of it
    writeChoice: async (id: string, rights: RightUses) => {
      const avatar = await scenario.read();

      return store.writeLinks(scenario.point(avatar), {
        nowMs: 12,
        rights,
        puts: [],
        play: { ...avatar.play, lastLinkID: id, tipEntryID: id },
        links: [
          {
            kind: 'entry',
            entry: {
              id,
              avatarID: 'a',
              historyID: 'a',
              previousID: avatar.play.lastLinkID ?? '',
              version: 1,
              kind: 'wear',
              role: 'other',
              body: null,
              facts: [],
              playedMs: 0,
              result: 'ok',
              deviceAtMs: 12,
              stated: { core: null, puts: [], pay: null },
            },
          },
        ],
      });
    },
  };
}

function pickRightID(rights: ReadonlyArray<SavedRight>) {
  return rights.at(-1)?.rightID ?? '';
}

function buildFact(itemID: string, rightID: string): WearFact {
  return {
    kind: 'wear',
    id: itemID,
    class: 'sword',
    lines: [{ stat: 'fight/damage', amount: 1 }],
    rightID,
  };
}

// a right that the game answered, to the sword unless a test names another item
function buildRight(
  rightID: string,
  fields: Pick<SavedRight, 'lastPosition' | 'state'> & { readonly itemID?: string },
): SavedRight {
  const itemID = fields.itemID ?? 'sword';

  return { ...fields, rightID, itemID, hash: hashReadFact(buildFact(itemID, rightID)) };
}
