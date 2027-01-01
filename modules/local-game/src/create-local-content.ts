import { unbuilt } from '@vers/caller';
import { startGame } from '@vers/play';
import type {
  BuiltRulesFile,
  ContentStore,
  GameCalls,
  GameParts,
  RulesSource,
  RunningGame,
} from '@vers/play/contract';
import { gameShape } from '@vers/play/tables';
import type { ContentDocument } from '@vers/rules';
import { LOWEST_APP_NUMBER } from '@vers/rules/contract';
import { openFile } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { trustingReplay } from './trusting-replay';
import { yesSigner } from './yes-signer';

interface LocalContentParts {
  readonly openEngine: () => Engine;
  readonly buildRulesFile: () => Promise<RulesSource>;
  readonly startingContent: ContentDocument;
  readonly random: GameParts['random'];
  readonly clock: GameParts['clock'];
}

interface OpenGame {
  readonly game: RunningGame;
  readonly calls: GameCalls;
}

export interface LocalContent {
  readonly content: ContentStore;
  readonly readRulesFile: (hash: string) => Promise<string>;
}

// Opening game.db a second time locks out the first opening, even in this process. So each call opens
// the file, and the next call waits until it closes.
export function createLocalContent(parts: LocalContentParts): LocalContent {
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
    replay: trustingReplay,
    signer: yesSigner,
    keys: { readStageKey: unbuilt, readCraftKey: unbuilt, readNodeKey: unbuilt },
    limits: {},
    dayLimitMs: null,
    random: parts.random,
    clock: parts.clock,

    // the game logs each fault on this computer
    reportError: () => {},
  });

  invariant(calls);

  return { game, calls };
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

  const kept = await game.addVersion({ checkedAgainst: null, rulesFile, content: null });

  if (kept.kind !== 'not-checked') {
    return;
  }

  const added = await game.addVersion({
    checkedAgainst: null,
    rulesFile,
    content: parts.startingContent,
  });

  invariant(added.kind === 'added', 'The local game took no starting content');
}
