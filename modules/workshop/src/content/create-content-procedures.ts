import { implement } from '@orpc/server';
import type { ContentDocument } from '@vers/rules';
import { isRules } from '@vers/rules/contract';
import { contract } from '@vers/workshop-contract';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { checkContent } from '../input/check-content';
import type { PublishedContent, WorkshopParts } from '../types';
import { runContentCheck } from './run-content-check';

const procedures = implement(contract).content;

export function createContentProcedures(parts: WorkshopParts) {
  const store = parts.content;

  const readStored = async (version: string) => {
    const answer = await store.readContent(version);

    invariant(answer.kind === 'found', `The game has no content ${version}`);

    return answer.content;
  };

  // the game numbers its content from 1
  const readPublished = async (liveVersion: string): Promise<PublishedContent> => {
    const versions = Array.from({ length: Number(liveVersion) - 1 }, (_, index) => index + 1);

    const earlier = await Promise.all(versions.map((version) => readStored(String(version))));
    const live = await readStored(liveVersion);

    return { live, earlier };
  };

  const loadRules = async (hash: string) => {
    const rules = await parts.loadRulesFile(hash);

    invariant(isRules(rules), 'Expected a rules file');

    return rules;
  };

  return {
    pull: procedures.pull.handler(async (options) => {
      const live = await store.readLive();
      const answer = await store.readContent(options.input.contentVersion ?? live.contentVersion);

      if (answer.kind === 'not-found') {
        throw options.errors.VERSION_UNKNOWN({ data: { live: live.contentVersion } });
      }

      return { ...answer.content, contentVersion: live.contentVersion };
    }),
    show: procedures.show.handler((options) => {
      const content = checkContent(options.input.content).document;

      return {
        activities: content.activities.map((activity) => activity.id),
        pools: content.encounter.pools.map((pool) => ({
          id: pool.id,
          enemies: pool.entries.flatMap((entry) => collectEnemies(content, pool.id, entry)),
        })),
      };
    }),
    check: procedures.check.handler(async (options) => {
      const live = await store.readLive();
      const fileHash = await parts.readFileHash();
      const rules = await loadRules(fileHash);
      const published = await readPublished(live.contentVersion);

      const report = runContentCheck(rules, published, options.input.content);

      return {
        rulesHash: fileHash,
        isLive: fileHash === live.fileHash,
        failures: report.failures,
        places: report.places,
      };
    }),
    publish: procedures.publish.handler(async (options) => {
      const errors = options.errors;
      const content = options.input.content;
      const version = content['contentVersion'];

      const live = await store.readLive();

      const createStaleError = (newest: string) =>
        errors.CONTENT_STALE({ data: { version: String(version), live: newest } });

      if (typeof version === 'string' && version !== live.contentVersion) {
        throw createStaleError(live.contentVersion);
      }

      const rules = await loadRules(live.fileHash);
      const published = await readPublished(live.contentVersion);

      const report = runContentCheck(rules, published, content);

      if (report.failures.length > 0 || !report.document) {
        throw errors.CONTENT_BROKEN({ data: { failures: report.failures } });
      }

      const answer = await store.publishContent(report.document, live.number);

      return match(answer)
        .with({ kind: 'published' }, (added) => ({ version: added.version }))
        .with({ kind: 'stale' }, (stale) => {
          throw createStaleError(stale.live);
        })
        .with({ kind: 'replaced' }, (replaced) => {
          throw errors.VERSION_REPLACED({ data: { live: String(replaced.live.number) } });
        })
        .exhaustive();
    }),
  };
}

type Pool = ContentDocument['encounter']['pools'][number];

function collectEnemies(content: ContentDocument, poolID: string, entry: Pool['entries'][number]) {
  const encounter = content.encounter;
  const enemy = encounter.archetypes.find((candidate) => candidate.id === entry.archetypeID);

  if (!enemy) {
    return [];
  }

  const alsoIn = encounter.pools
    .filter(
      (pool) =>
        pool.id !== poolID && pool.entries.some((other) => other.archetypeID === entry.archetypeID),
    )
    .map((pool) => pool.id);

  return [{ enemy: { ...enemy }, weight: entry.weight, alsoIn }];
}
