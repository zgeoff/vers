import { expect, test } from 'bun:test';
import { buildMockGameCalls } from './build-mock-game-calls';

test('it refuses each call that the test leaves out', async () => {
  const calls = buildMockGameCalls();

  await expect(calls.players.deliver()).rejects.toThrow('Unexpected call');
  await expect(calls.services.readReports()).rejects.toThrow('Unexpected call');
});

test('it answers with the calls that the test gives', async () => {
  const calls = buildMockGameCalls(
    { deliver: () => Promise.resolve('sent') },
    { readReports: () => Promise.resolve('read') },
  );

  const answers = await Promise.all([calls.players.deliver(), calls.services.readReports()]);

  expect(answers).toStrictEqual(['sent', 'read']);
});
