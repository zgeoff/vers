import { implement } from '@orpc/server';
import { readPublished } from '@vers/play/content-check';
import type { ContentDocument } from '@vers/rules';
import { isRulesFile } from '@vers/rules/tools';
import { contract } from '@vers/workshop-contract';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { checkContent } from '../input/check-content';
import type { Game, WorkshopParts } from '../types';
import { playChecked } from './play-checked';
import { runContentCheck } from './run-content-check';

const procedures = implement(contract).content;

export function createContentProcedures(parts: WorkshopParts) {
  // the note names the game for a refusal too, and while the live game opens
  const reachGame = (isLive: boolean) => {
    const game = isLive ? parts.liveGame : parts.game;

    parts.writeNote(`Reaching ${game.name}.\n`);

    return game;
  };

  const loadRules = async (hash: string, game: Game) => {
    const rules = await parts.loadRulesFile(hash, game);

    invariant(
      isRulesFile(rules),
      'The live rules file is older than this checkout. Release the rules first. For a game on this computer, pull its content, delete game.db in its folder, set contentVersion to "1" in the content, then publish.',
    );

    return rules;
  };

  return {
    status: procedures.status.handler(async (options) => {
      const game = reachGame(options.input.live);

      const live = await game.content.readLive();

      return { game: game.name, contentVersion: live.contentVersion };
    }),
    pull: procedures.pull.handler(async (options) => {
      const game = reachGame(options.input.live);
      const store = game.content;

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
        slots: content.gear.slots.map((slot) => ({
          id: slot.id,
          title: slot.title,
          items: collectItems(content, slot.takes),
        })),
      };
    }),
    check: procedures.check.handler(async (options) => {
      const game = reachGame(options.input.live);
      const store = game.content;

      const live = await store.readLive();
      const fileHash = await parts.readFileHash();
      const rules = await loadRules(fileHash, game);
      const published = await readPublished(store, live.contentVersion);

      const report = runContentCheck(rules, published, options.input.content);

      return {
        game: game.name,
        rulesHash: fileHash,
        isLive: fileHash === live.fileHash,
        failures: report.failures,
        places: report.places,
      };
    }),
    publish: procedures.publish.handler(async (options) => {
      const errors = options.errors;
      const game = reachGame(options.input.live);
      const store = game.content;
      const content = options.input.content;
      const version = content['contentVersion'];

      const live = await store.readLive();

      const createStaleError = (newest: string) =>
        errors.CONTENT_STALE({ data: { version: String(version), live: newest } });

      if (typeof version === 'string' && version !== live.contentVersion) {
        throw createStaleError(live.contentVersion);
      }

      const rules = await loadRules(live.fileHash, game);
      const published = await readPublished(store, live.contentVersion);

      const checked = playChecked(rules, published, content);

      if (checked.failures.length > 0 || !checked.document) {
        throw errors.CONTENT_BROKEN({ data: { failures: [...checked.failures] } });
      }

      const answer = await store.publishContent(checked.document, live.number);

      return match(answer)
        .with({ kind: 'published' }, (added) => ({ game: game.name, version: added.version }))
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

function collectItems(content: ContentDocument, classes: ReadonlyArray<string>) {
  const items = content.items;

  return items.bases
    .filter((base) => classes.includes(base.class))
    .map((base) => ({
      name: base.name,
      title: base.title,
      mostAffixes: base.slots,
      affixes: items.affixes
        .filter((affix) => affix.fits.includes(base.class))
        .map((affix) => ({ name: affix.name, title: affix.title })),
    }));
}
