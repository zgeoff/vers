import { ORPCError, implement } from '@orpc/server';
import { contract } from '@vers/game-contract';
import type { ToolCalls } from '@vers/play';
import { buildContentSchema } from '@vers/rules/content';
import { isContentDocument } from '@vers/rules/contract';
import { resolveEffectStats } from '@vers/rules/workshop';
import { faucets } from './faucets.generated';

const paidNames = Object.values(faucets).flatMap((rows) => rows.map((row) => row.name));
const contentSchema = buildContentSchema(resolveEffectStats(), [], { faucets: paidNames });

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

      // the workshop checks its fights, and only the game knows what its features pay out
      const issue = contentSchema.safeParse(content, { jitless: true }).error?.issues[0];

      if (issue || !isContentDocument(content)) {
        // an issue with no path is a name that one part uses, or a feature pays out, and none defines
        console.warn('Refused content', { path: issue?.path ?? [], paidNames });
        throw new ORPCError('BAD_REQUEST');
      }

      return tools.content.publishContent(content, options.input.checkedAgainst);
    }),
    addVersion: os.addVersion.handler((options) =>
      tools.addVersion({ ...options.input, content: null }),
    ),
  };
}
