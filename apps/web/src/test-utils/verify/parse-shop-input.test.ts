import { expect, test } from 'bun:test';
import { parseShopInput } from './parse-shop-input';

test('it accepts only the matching offer page or sale shape', () => {
  expect(parseShopInput('listOffers', '{"afterID":null}')).toStrictEqual({ afterID: null });
  expect(parseShopInput('listOffers', '{"afterID":"a"}')).toStrictEqual({ afterID: 'a' });
  expect(parseShopInput('sell', '{"itemID":"a"}')).toStrictEqual({ itemID: 'a' });
  expect(() => parseShopInput('listOffers', '{"itemID":"a"}')).toThrow();
  expect(() => parseShopInput('sell', '{"afterID":null}')).toThrow();
});
