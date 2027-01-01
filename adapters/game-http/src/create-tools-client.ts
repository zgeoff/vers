import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { NoReplyError } from '@vers/caller';
import { createServiceLink } from '@vers/caller/service-client';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import { contract } from '@vers/game-contract';
import type { BuiltRulesFile, ContentAnswer, ToolCalls } from '@vers/play/contract';

// the game waits for the replay service, which gets 35 seconds
const peer = { to: 'game', timeoutMs: 40_000 } as const;

type Content = Extract<ContentAnswer, { kind: 'found' }>['content'];

interface ToolsClient extends Pick<ToolCalls, 'content' | 'readReleasedContent' | 'readRulesFile'> {
  readonly addVersion: (
    checkedAgainst: number,
    rulesFile: BuiltRulesFile,
    content: Content,
  ) => ReturnType<ToolCalls['addVersion']>;
}

export function createToolsClient(
  options: ServiceClientOptions,
  isContent: (value: object) => value is Content,
): ToolsClient {
  const link = createServiceLink(contract.services, peer, options);
  const client: RouterContractClient<typeof contract.services> = createORPCClient(link);

  const parseAnswer = (answer: Awaited<ReturnType<typeof client.readContent>>): ContentAnswer => {
    if (answer.kind === 'not-found') {
      return answer;
    }

    const content = answer.content;

    if (!isContent(content)) {
      throw new NoReplyError('The game sent content with no contentVersion');
    }

    return { kind: 'found', content };
  };

  return {
    content: {
      readLive: () => client.readLive(),
      readContent: async (version) => {
        const answer = await client.readContent({ version });

        return parseAnswer(answer);
      },
      publishContent: (content, checkedAgainst) =>
        client.publishContent({ content, checkedAgainst }),
    },
    readRulesFile: (hash) => client.readRulesFile({ hash }),
    readReleasedContent: async () => {
      const answer = await client.readReleasedContent();

      return parseAnswer(answer);
    },
    addVersion: (checkedAgainst, rulesFile, content) =>
      client.addVersion({ checkedAgainst, rulesFile, content }),
  };
}
