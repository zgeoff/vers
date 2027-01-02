import { getLogger } from '@logtape/logtape';
import { ORPCError, implement } from '@orpc/server';
import { contract } from '@vers/game-contract';
import type { GameParts, ToolCalls } from '@vers/play';
import { buildContentSchema } from '@vers/rules/content';
import { isContentDocument } from '@vers/rules/contract';
import { resolveEffectStats, soloFeatureNames } from '@vers/rules/tools';
import { faucets } from './faucets.generated';

const limits: GameParts['limits'] = faucets;
const paidNames = Object.values(limits).flatMap((rows) => rows.map((row) => row.name));
const effectStats = resolveEffectStats();

export function createToolsRouter(tools: ToolCalls) {
  const os = implement(contract.services);

  return {
    readLive: os.readLive.handler(() => tools.content.readLive()),
    readContent: os.readContent.handler((options) =>
      tools.content.readContent(options.input.version),
    ),
    readRulesFile: os.readRulesFile.handler((options) => tools.readRulesFile(options.input.hash)),
    publishContent: os.publishContent.handler(async (options) => {
      const content = options.input.content;

      const live = await tools.content.readContent(null);

      const previous = live.kind === 'found' ? [live.content] : [];

      // whoever publishes has played its fights, and only the game knows what its features pay out
      const schema = buildContentSchema(effectStats, soloFeatureNames, {
        faucets: paidNames,
        previous,
      });

      const issue = schema.safeParse(content, { jitless: true }).error?.issues[0];

      if (issue || !isContentDocument(content)) {
        // an issue with no path is a name that nothing defines, or one that the live content defines
        // in another way
        getLogger(['vers', 'game']).warn('Refused content', {
          path: issue?.path ?? [],
          paidNames,
        });

        throw new ORPCError('BAD_REQUEST');
      }

      return tools.content.publishContent(content, options.input.checkedAgainst);
    }),
    readReleasedContent: os.readReleasedContent.handler(() => tools.readReleasedContent()),
    addVersion: os.addVersion.handler((options) => {
      const { content, ...version } = options.input;

      if (!isContentDocument(content)) {
        throw new ORPCError('BAD_REQUEST');
      }

      return tools.addVersion({ ...version, content: { kind: 'released', document: content } });
    }),
    listFights: os.listFights.handler((options) => tools.fights.list(options.input)),
    listHeldAvatars: os.listHeldAvatars.handler(() => tools.holds.list()),
    retryHeldAvatars: os.retryHeldAvatars.handler((options) => tools.holds.retry(options.input)),
    createTestAvatar: os.createTestAvatar.handler((options) =>
      tools.testAccounts.createAvatar(options.input),
    ),
    resetTestAccount: os.resetTestAccount.handler((options) =>
      tools.testAccounts.reset(options.input),
    ),
  };
}
