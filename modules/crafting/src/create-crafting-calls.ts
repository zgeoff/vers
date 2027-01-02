import { submitWithYes } from '@vers/feature';
import type { CallingAvatar, FeatureDeps, PayAnswer } from '@vers/feature';
import { hashItemContent } from '@vers/item';
import type { ItemContent } from '@vers/item';
import { countsSchema, nameSchema } from '@vers/ledger-contract';
import type { Ask, AvatarID, Consent, ItemID } from '@vers/ledger-contract';
import { P, match } from 'ts-pattern';
import { z } from 'zod';
import { collectOffers } from './collect-offers';

// what the player was asked, under the ID of the item that the craft burns
const rowSchema = z.object({ craft: nameSchema, revision: nameSchema, price: countsSchema });

type Row = z.infer<typeof rowSchema>;

type Player = CallingAvatar<Row>;

interface ListInput {
  afterID: ItemID | null;
}

interface CraftInput {
  itemID: ItemID;
  craft: string;
  yes: Consent | null;
}

type CraftAnswer = PayAnswer | { kind: 'recipe-changed' } | { kind: 'does-not-fit' };

export function createCraftingCalls(deps: Pick<FeatureDeps, 'ledger' | 'readItemContent'>) {
  const listOffers = async (player: Player, input: ListInput) => {
    const content = await deps.readItemContent();
    const gear = await player.goods.listGear(input.afterID);

    const recipes = collectRecipes(content);
    const free = gear.flatMap((row) => (row.kind === 'free' ? [row.item] : []));

    return {
      revision: hashItemContent(content),
      recipes: recipes.map((recipe) => ({
        craft: recipe.name,
        title: recipe.title,
        price: recipe.price.map((count) => ({ ...count })),
      })),
      offers: collectOffers(free, recipes, content),
      nextID: gear.length === 500 ? (gear.at(-1)?.item.id ?? null) : null,
    };
  };

  const askForCraft = async (player: Player, input: CraftInput): Promise<CraftAnswer> => {
    const content = await deps.readItemContent();
    const [item] = await deps.ledger.readItems([input.itemID]);

    const recipe = collectRecipes(content).find((candidate) => candidate.name === input.craft);

    // the ledger refuses an item with no room, and burns nothing
    if (!item || !recipe) {
      return { kind: 'does-not-fit' };
    }

    const price = recipe.price.map((count) => ({ ...count }));
    const row: Row = { craft: recipe.name, revision: hashItemContent(content), price };

    player.rows.update(item.id, () => row);

    return { kind: 'needs-yes', ask: buildCraft(player.avatarID, item.id, row) };
  };

  const craft = async (player: Player, input: CraftInput): Promise<CraftAnswer> => {
    const completion = await player.readCompletion(input.itemID);

    if (completion.kind === 'completed') {
      return completion.receipt;
    }

    if (completion.kind !== 'absent') {
      return completion;
    }

    const asked = player.rows.read(input.itemID);

    if (input.yes === null || asked === null) {
      return askForCraft(player, input);
    }

    const ask = buildCraft(player.avatarID, input.itemID, asked);

    const answer = await submitWithYes(deps.ledger, ask, input.yes);

    return match(answer)
      .returnType<CraftAnswer>()
      .with({ kind: 'refused', why: 'craft-changed' }, () => ({ kind: 'recipe-changed' }))
      .with({ kind: 'refused', why: 'no-such-craft' }, () => ({ kind: 'does-not-fit' }))
      .with(P._, (other) => other)
      .exhaustive();
  };

  return { rowSchema, listOffers, craft };
}

function collectRecipes(content: ItemContent) {
  return content.crafts.filter((craft) => craft.name.startsWith('crafting/'));
}

function buildCraft(avatarID: AvatarID, itemID: ItemID, asked: Row): Ask {
  return {
    key: itemID,
    moves: [
      {
        kind: 'burn',
        from: { kind: 'avatar', avatarID },
        goods: { items: [], counts: asked.price },
      },
      { kind: 'craft', by: avatarID, itemID, craft: asked.craft, revision: asked.revision },
    ],
  };
}
