import { ORPCError, implement } from '@orpc/server';
import { contract } from '@vers/game-contract';
import type { ToolCalls } from '@vers/play';
import { isContentDocument } from '@vers/rules/contract';

export function createToolsRouter(tools: Omit<ToolCalls, 'holds'>) {
  const os = implement(contract.services);

  return {
    readLive: os.readLive.handler(() => tools.content.readLive()),
    readContent: os.readContent.handler((options) =>
      tools.content.readContent(options.input.version),
    ),
    readRulesFile: os.readRulesFile.handler((options) => tools.readRulesFile(options.input.hash)),
    publishContent: os.publishContent.handler((options) => {
      const content = options.input.content;

      if (!isContentDocument(content)) {
        throw new ORPCError('BAD_REQUEST', { message: 'The content has no contentVersion' });
      }

      return tools.content.publishContent(content, options.input.checkedAgainst);
    }),
    addVersion: os.addVersion.handler((options) =>
      tools.addVersion({ ...options.input, content: null }),
    ),
  };
}
