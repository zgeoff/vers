import { z } from 'zod';
import { isPublicKey } from './is-public-key';

const keyList = z.array(z.string().refine(isPublicKey, 'expected Ed25519 public keys alone'));

// zod's own message quotes an unknown name, which can be a key that landed in the wrong place
const wrongNames = 'expected the lists that the service knows, and no other name';

const keyLists = z.strictObject(
  {
    players: keyList,
    yeses: keyList,
    services: z.strictObject(
      { features: keyList, game: keyList, operator: keyList, web: keyList, release: keyList },
      wrongNames,
    ),
  },
  wrongNames,
);

export const publicKeysSchema = z
  .string()
  .transform((text, ctx) => {
    try {
      const value: unknown = JSON.parse(text);

      return value;
    } catch {
      ctx.addIssue({ code: 'custom', message: 'invalid public keys' });

      return z.NEVER;
    }
  })
  .pipe(keyLists);
