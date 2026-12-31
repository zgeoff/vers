import { expect, test } from 'bun:test';
import { OpenAPIGenerator } from '@orpc/openapi';
import { ZodToJsonSchemaConverter } from '@orpc/zod';
import { sessionContract } from './session-contract';

test('it declares TRANSACTION_MISMATCH on stepUp.consumePendingTransaction', () => {
  expect(sessionContract.stepUp.consumePendingTransaction['~orpc'].errorMap).toContainKey(
    'TRANSACTION_MISMATCH',
  );
});

test('it declares only PASSWORD_CHANGED on createSession', () => {
  expect(Object.keys(sessionContract.createSession['~orpc'].errorMap)).toStrictEqual([
    'PASSWORD_CHANGED',
  ]);
});

test('it declares no errors on getSigningKeys', () => {
  expect(Object.keys(sessionContract.getSigningKeys['~orpc'].errorMap)).toBeEmpty();
});

test('it generates a valid OpenAPI document from the session contract', async () => {
  const generator = new OpenAPIGenerator({
    converters: [new ZodToJsonSchemaConverter()],
  });

  const document = await generator.generate(sessionContract, {
    base: { info: { title: 'accounts-contract', version: '0.0.0' } },
  });

  const pathCount = Object.keys(document.paths!).length;

  expect(document.openapi).toBeDefined();
  expect(pathCount).toBeGreaterThan(0);
});
