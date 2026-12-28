import { gameShape } from '@vers/game-tables';
import { openFile } from '@vers/sqlite';
import type { Engine, SQLiteFile } from '@vers/sqlite';
import { decideBatch } from '../../../modules/ownership/ledger/src/decisions/decide-batch';
import type { State } from '../../../modules/ownership/ledger/src/decisions/types';
import {
  checkStoredBatch,
  seedLedger,
} from '../../../modules/ownership/ledger/src/test-utils/check-stored-batch';
import { registerLedgerCases } from '../../../modules/ownership/ledger/src/test-utils/register-ledger-cases';
import { createTrialLedger } from './create-trial-ledger';

export async function runStoredCases(open: () => Engine) {
  const pending: Array<Parameters<typeof decideBatch>> = [];

  const read = <T>(state: State, query: (file: SQLiteFile) => T) => {
    const file = openGame(open());

    try {
      seedLedger(file, state);

      return query(file);
    } finally {
      file.close();
    }
  };

  const cases = registerLedgerCases({
    expect,
    decideBatch(state, context, input) {
      pending.push([state, context, input]);

      return decideBatch(state, context, input);
    },
    readGear(state, id, after) {
      return read(state, (file) => {
        const ledger = createTrialLedger(file);

        return file.run((tx) => ledger.transaction(tx).listGear(id, after));
      });
    },
    readRight(state, id, item) {
      return read(state, (file) => {
        const ledger = createTrialLedger(file);

        return file.run((tx) => ledger.transaction(tx).readRight(id, item));
      });
    },
  });

  for (const entry of cases) {
    try {
      entry.run();

      for (const attempt of pending) {
        const file = openGame(open());

        try {
          seedLedger(file, attempt[0]);

          await checkStoredBatch(file, ...attempt);
        } finally {
          file.close();
        }
      }

      pending.length = 0;
    } catch (error) {
      throw new Error(entry.name, { cause: error });
    }
  }

  const engine = open();
  const file = openGame(engine);

  try {
    await checkRestore(file, engine);
    await checkLargeBurn(file);
  } finally {
    file.close();
  }

  return cases.length;
}

function openGame(engine: Engine) {
  const opened = openFile(engine, gameShape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  return opened.file;
}

function expect(value: unknown) {
  const toStrictEqual = (expected: unknown) => {
    if (!isMatch(value, expected)) {
      throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(value)}`);
    }
  };

  return {
    toStrictEqual,
    toBeNull: () => {
      toStrictEqual(null);
    },
  };
}

expect.any = acceptType;

function acceptType(kind: ArrayConstructor | StringConstructor) {
  return kind;
}

function isMatch(actual: unknown, expected: unknown): boolean {
  if (expected === String) {
    return typeof actual === 'string';
  }

  if (expected === Array) {
    return Array.isArray(actual);
  }

  if (Object.is(actual, expected)) {
    return true;
  }

  if (typeof actual !== 'object' || !actual || typeof expected !== 'object' || !expected) {
    return false;
  }

  if (
    Array.isArray(actual) !== Array.isArray(expected) ||
    Object.keys(actual).length !== Object.keys(expected).length
  ) {
    return false;
  }

  return Object.keys(expected).every(
    (key) =>
      Object.hasOwn(actual, key) && isMatch(Reflect.get(actual, key), Reflect.get(expected, key)),
  );
}

async function checkRestore(file: SQLiteFile, engine: Engine) {
  const ledger = createTrialLedger(file);

  file.run((tx) => {
    const owner = ledger.transaction(tx);

    owner.addAvatar('ada', 'trade');
    owner.addAvatar('bo', 'trade');

    owner.submit({
      key: 'pay',
      moves: [
        {
          kind: 'mint',
          to: 'ada',
          items: [
            { id: 'sword', base: 'old', class: 'weapon', baseLines: [], affixes: [], madeFrom: [] },
          ],
          counts: [],
        },
        { kind: 'mint', to: 'bo', items: [], counts: [{ name: 'gold', amount: 5 }] },
      ],
    });
  });

  const market = ledger.feature('market');
  const price = { name: 'gold', amount: 5 };

  await market.submit({
    key: 'list',
    moves: [
      {
        kind: 'hold',
        holdID: 'listing',
        owner: { kind: 'avatar', avatarID: 'ada' },
        itemID: 'sword',
        terms: [{ kind: 'sell', to: 'anyone', for: price }],
      },
    ],
    consents: [{ by: 'ada', signature: 'ok', untilMs: 20 }],
  });

  const before = await market.readHold('listing');

  if (before?.terms.length !== 1 || before.economy !== 'trade') {
    throw new Error('Missing listing');
  }

  file.run(() => {
    gameShape.onRestore(engine.all);
  });

  const restored = await market.readHold('listing');

  const right = file.run((tx) => ledger.transaction(tx).readRight('ada', 'sword'));

  const gear = await ledger.avatar('ada').listGear(null);

  if (restored?.terms.length !== 0 || right !== null || gear[0]?.kind !== 'held') {
    throw new Error('Restore must clear terms and keep the hold');
  }

  const sale = await market.submit({
    key: 'buy',
    moves: [{ kind: 'sell', holdID: 'listing', itemID: 'sword', to: 'bo', price }],
    consents: [{ by: 'bo', signature: 'ok', untilMs: 20 }],
  });

  if (sale.kind !== 'refused' || sale.why !== 'terms-differ') {
    throw new Error(`Restored sale: ${JSON.stringify(sale)}`);
  }
}

async function checkLargeBurn(file: SQLiteFile) {
  const answer = await createTrialLedger(file)
    .feature('market')
    .submit({
      key: 'big',
      moves: [
        {
          kind: 'burn',
          from: { kind: 'avatar', avatarID: 'ada' },
          goods: { items: Array.from({ length: 40_000 }, (_, index) => String(index)), counts: [] },
        },
      ],
      consents: [{ by: 'ada', signature: 'ok', untilMs: 20 }],
    });

  if (answer.kind !== 'refused' || answer.why !== 'not-yours') {
    throw new Error('Large burn failed');
  }
}
