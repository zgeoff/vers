import { expect, test } from 'bun:test';
import { readFreePorts } from './read-free-port';

test('it picks a distinct port for each part of the stack', () => {
  const ports = readFreePorts(11);

  expect(new Set(ports).size).toBe(11);
});

test('it never picks a port that another process will bind', () => {
  const taken = new Set(readFreePorts(5));

  const ports = readFreePorts(20, taken);

  expect(ports.filter((port) => taken.has(port))).toStrictEqual([]);
});
