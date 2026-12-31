import { ORPCError } from '@orpc/client';
import { NoReplyError } from '@vers/caller';
import type { ContentStore, ToolCalls } from '@vers/play/contract';

interface LiveContent {
  readonly content: ContentStore;
  readonly readRulesFile: (hash: string) => Promise<string>;
}

export function createLiveContent(
  tools: Pick<ToolCalls, 'content' | 'readRulesFile'>,
): LiveContent {
  const content = tools.content;

  return {
    content: {
      readLive: () => waitForAnswer(content.readLive()),
      readContent: (version) => waitForAnswer(content.readContent(version)),
      publishContent: (document, checkedAgainst) =>
        waitForAnswer(content.publishContent(document, checkedAgainst)),
    },
    readRulesFile: async (hash) => {
      const file = await waitForAnswer(tools.readRulesFile(hash));

      if (file.kind === 'not-found') {
        throw new Error(`The game has no rules file ${hash}`);
      }

      return file.source;
    },
  };
}

// the command line exits with its code for "try again" on this error, and with a bug's on any other
async function waitForAnswer<Answer>(answer: Promise<Answer>) {
  try {
    return await answer;
  } catch (error) {
    throw error instanceof NoReplyError
      ? new ORPCError('SERVICE_UNAVAILABLE', { message: error.message, cause: error })
      : error;
  }
}
