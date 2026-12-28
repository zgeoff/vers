import { z } from 'zod';

const sale = z.strictObject({ itemID: z.string().min(1) });
const page = z.strictObject({ afterID: z.string().nullable() });

export function parseShopInput(name: unknown, sent: string) {
  const schema = name === 'listOffers' ? page : sale;

  return schema.parse(JSON.parse(sent));
}
