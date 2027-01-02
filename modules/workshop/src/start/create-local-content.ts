import { startGame } from '@vers/play';
import type { BuiltRulesFile, GameCalls, RunningGame } from '@vers/play/contract';
import { gameShape } from '@vers/play/tables';
import { LOWEST_APP_NUMBER } from '@vers/rules/contract';
import { openFile } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import type { Game } from '../types';
import type { LocalContentParts } from './types';

interface OpenGame {
  readonly game: RunningGame;
  readonly calls: GameCalls;
}

// Opening game.db a second time locks out the first opening, even in this process. So each call opens
// the file, and the next call waits until it closes.
export function createLocalContent(parts: LocalContentParts): Game {
  let last: Promise<unknown> = Promise.resolve();
  let isLive = false;

  const runAfter = async <Result>(
    previous: Promise<unknown>,
    call: (open: OpenGame) => Promise<Result>,
  ) => {
    await Promise.allSettled([previous]);

    const open = await openGame(parts);

    try {
      if (!isLive) {
        await startLive(open.game, parts);

        isLive = true;
      }

      return await call(open);
    } finally {
      await open.game.stop();
    }
  };

  const runNext = <Result>(call: (open: OpenGame) => Promise<Result>) => {
    const next = runAfter(last, call);

    last = next;

    return next;
  };

  return {
    name: 'the game on this computer',
    content: {
      readLive: () => runNext((open) => open.game.content.readLive()),
      readContent: (version) => runNext((open) => open.game.content.readContent(version)),
      publishContent: (content, checkedAgainst) =>
        runNext((open) => open.game.content.publishContent(content, checkedAgainst)),
    },
    readRulesFile: (hash) =>
      runNext(async (open) => {
        const player = { accountID: 'workshop', sessionID: null };

        const file = await open.calls.players.readRulesFile(player, { fileHash: hash });

        return file.source;
      }),
  };
}

async function openGame(parts: LocalContentParts): Promise<OpenGame> {
  const opened = openFile(parts.openEngine(), gameShape);

  if (opened.kind !== 'opened') {
    throw new Error(
      `This checkout can't read the workshop's game.db (${opened.kind}). Delete the file to start again from the starting content.`,
    );
  }

  let calls: GameCalls | undefined;

  const game = await startGame({
    link: {
      open: (given) => {
        calls = given;

        return Promise.resolve({ stop: () => Promise.resolve() });
      },
    },
    file: opened.file,
    replay: parts.replay,
    signer: parts.signer,
    keys: { readStageKey: readNoKey, readCraftKey: readNoKey, readNodeKey: readNoKey },
    limits: {},
    retired: [],
    dayLimitMs: null,
    random: parts.random,
    clock: parts.clock,

    // nothing leaves this computer, and no logger runs here
    reportError: (error) => {
      console.error(error);
    },
  });

  invariant(calls);

  return { game, calls };
}

// nobody plays this game, so nothing rolls from a key
function readNoKey() {
  return Promise.resolve({ kind: 'unknown' } as const);
}

// A game that already takes play keeps its rules and its content, as the live game does when someone
// opens the workshop. Only a game with no live version takes this checkout's.
async function startLive(game: RunningGame, parts: LocalContentParts) {
  const unchanged = { checkedAgainst: null, rulesFile: null, content: null };

  const current = await game.addVersion(unchanged);

  if (current.kind !== 'not-checked') {
    return;
  }

  const source = await parts.buildRulesFile();

  const rulesFile: BuiltRulesFile = {
    hash: source.hash,
    source: source.source,
    results: { shape: 1, lowestAppNumber: LOWEST_APP_NUMBER, chains: [], lastStates: {} },
  };

  const added = await game.addVersion({
    checkedAgainst: null,
    rulesFile,
    content: { kind: 'released', document: parts.startingContent },
  });

  invariant(added.kind === 'added', 'The local game took no starting content');
}
