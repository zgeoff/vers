import {
  accountSchema,
  buildGearRowSchema,
  buildItemSchema,
  craftLineSchema,
  nameSchema,
  toListSchema,
} from '@vers/ledger-contract';
import { z } from 'zod';
import { rewardsPageSchema } from './rewards-page-schema';

const id = z.string().min(1);
const avatarID = id;
const name = z.string().regex(/^[A-Za-z]{3,16}$/u);
const way = z.enum(['self-found', 'trade']);

const listedAvatarSchema = z.strictObject({
  avatarID,
  name,
  way,
  xp: z.int().nonnegative(),
  level: z.int().positive(),
  createdAtMs: z.int().nonnegative(),
});

const createdSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('created'), avatar: listedAvatarSchema }),
  z.strictObject({ kind: z.literal('name-taken') }),
  z.strictObject({ kind: z.literal('too-many'), most: z.literal(5) }),
]);

const gearRowSchema = buildGearRowSchema(nameSchema);

const goodsSchema = z.strictObject({
  account: accountSchema,
  gear: toListSchema(z.array(gearRowSchema).max(500)),
});

const ids = toListSchema(z.array(id).max(500));
const itemSchema = buildItemSchema(nameSchema);
const ownedItemSchema = z.strictObject({ item: itemSchema, ownerName: name.nullable() });
const namedAvatarSchema = z.strictObject({ avatarID, name });

const askedCraftSchema = z.strictObject({
  itemID: id,
  craft: nameSchema,
  revision: nameSchema,
});

const namedCraftSchema = z.strictObject({
  ...askedCraftSchema.shape,

  // none when the craft can't change the item, or its revision isn't the live one
  adds: toListSchema(z.array(craftLineSchema)),
});

const namesInputSchema = z.strictObject({
  itemIDs: ids,
  avatarIDs: ids,
  crafts: toListSchema(z.array(askedCraftSchema).max(100)),
});

const namesSchema = z.strictObject({
  items: toListSchema(z.array(ownedItemSchema)),
  avatars: toListSchema(z.array(namedAvatarSchema)),
  crafts: toListSchema(z.array(namedCraftSchema)),
});

// what a screen asks of the game itself. The device's contract carries the same calls to the device
export const screenCalls = {
  readRewards: {
    input: z.strictObject({ avatarID, cursor: z.string().nullable() }),
    output: rewardsPageSchema,
  },
  readGoods: {
    input: z.strictObject({ avatarID, afterID: id.nullable() }),
    output: goodsSchema,
  },
  readNames: { input: namesInputSchema, output: namesSchema },
  createAvatar: { input: z.strictObject({ requestID: id, name, way }), output: createdSchema },
  listAvatars: { output: toListSchema(z.array(listedAvatarSchema)) },
  renameAvatar: {
    input: z.strictObject({ avatarID, name }),
    output: z.strictObject({ kind: z.enum(['renamed', 'name-taken']) }),
  },
  deleteAvatar: {
    // what the player typed, which may be no name an avatar can have
    input: z.strictObject({ avatarID, name: id }),
    output: z.strictObject({ kind: z.enum(['deleted', 'name-differs']) }),
  },
};
