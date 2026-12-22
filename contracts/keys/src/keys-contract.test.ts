import { expect, test } from 'bun:test';
import { OpenAPIGenerator } from '@orpc/openapi';
import { ZodToJsonSchemaConverter } from '@orpc/zod';
import { keysContract } from './keys-contract';

test('it declares UNAUTHORIZED, FORBIDDEN, and NOT_FOUND on deriveAvatarKey', () => {
  expect(keysContract.deriveAvatarKey['~orpc'].errorMap).toContainAllKeys([
    'UNAUTHORIZED',
    'FORBIDDEN',
    'NOT_FOUND',
  ]);
});

test('it declares UNAUTHORIZED, FORBIDDEN, and NOT_FOUND on deriveScopeSecret', () => {
  expect(keysContract.deriveScopeSecret['~orpc'].errorMap).toContainAllKeys([
    'UNAUTHORIZED',
    'FORBIDDEN',
    'NOT_FOUND',
  ]);
});

test('it generates a valid OpenAPI document from the keys contract', async () => {
  const generator = new OpenAPIGenerator({
    converters: [new ZodToJsonSchemaConverter()],
  });

  const document = await generator.generate(keysContract, {
    base: { info: { title: 'contract-keys', version: '0.0.0' } },
  });

  const pathCount = Object.keys(document.paths!).length;

  expect(document.openapi).toBeDefined();
  expect(pathCount).toBeGreaterThan(0);
});
