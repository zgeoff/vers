import { ORPCError } from '@orpc/client';
import { NoReplyError } from '@vers/caller';
import type { ToolCalls } from '@vers/play/contract';
import type { Game } from '../types';

type Tools = Pick<ToolCalls, 'content' | 'readRulesFile'>;

// Opens the live game at the first call, since most commands never reach it.
export function createLiveContent(openTools: () => Promise<Tools>): Game {
  return {
    name: 'the live game',
    content: {
      readLive: () => callGame(openTools, (tools) => tools.content.readLive()),
      readContent: (version) => callGame(openTools, (tools) => tools.content.readContent(version)),
      publishContent: (document, checkedAgainst) =>
        callGame(openTools, (tools) => tools.content.publishContent(document, checkedAgainst)),
    },
    readRulesFile: async (hash) => {
      const file = await callGame(openTools, (tools) => tools.readRulesFile(hash));

      if (file.kind === 'not-found') {
        throw new Error(`The game has no rules file ${hash}`);
      }

      return file.source;
    },
  };
}

// the command line exits with its code for "try again" on this error, and with a bug's on any other
async function callGame<Answer>(
  openTools: () => Promise<Tools>,
  call: (tools: Tools) => Promise<Answer>,
) {
  try {
    const tools = await openTools();

    return await call(tools);
  } catch (error) {
    throw error instanceof NoReplyError
      ? new ORPCError('SERVICE_UNAVAILABLE', { message: error.message, cause: error })
      : error;
  }
}
