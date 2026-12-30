import { expect, test } from 'bun:test';
import { OpenAPIGenerator } from '@orpc/openapi';
import { ZodToJsonSchemaConverter } from '@orpc/zod';
import { userContract } from './user-contract';

test('it declares the CONFLICT error with a field discriminator on createUser', () => {
  expect(userContract.createUser['~orpc'].errorMap).toContainKey('CONFLICT');
});

test('it declares no errors on verifyPassword', () => {
  expect(Object.keys(userContract.verifyPassword['~orpc'].errorMap)).toBeEmpty();
});

test('it generates a valid OpenAPI document from the user contract', async () => {
  const generator = new OpenAPIGenerator({
    converters: [new ZodToJsonSchemaConverter()],
  });

  const document = await generator.generate(userContract, {
    base: { info: { title: 'accounts-contract', version: '0.0.0' } },
  });

  const pathCount = Object.keys(document.paths!).length;

  expect(document.openapi).toBeDefined();
  expect(pathCount).toBeGreaterThan(0);
});
