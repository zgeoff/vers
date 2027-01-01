import { openBrowserPlayStore } from '@vers/device-browser';
import { collectStoreCases } from '@vers/device/test-utils/collect-store-cases';
import type { Check, PutFault } from '../types';
import { failPut } from './fail-put';

export async function runCase(caseName: string, fault: PutFault): Promise<ReadonlyArray<Check>> {
  const storeCase = collectStoreCases().find((candidate) => candidate.name === caseName);

  if (!storeCase) {
    throw new Error(`No shared case named ${caseName}`);
  }

  const name = `case-${crypto.randomUUID()}`;
  const checks: Array<Check> = [];

  const open = async (playFormat?: number) => {
    const opened = await openBrowserPlayStore(name, () => {}, playFormat);

    return opened.store;
  };

  await storeCase.run({
    open,
    reopen: open,
    failPut: (index) => {
      failPut(index, fault);
    },
    expect: (value) => {
      const actual = structuredClone(value);

      const pushCheck = (
        matcher: Exclude<Check['matcher'], 'toMatchObject'>,
        expected?: unknown,
      ) => {
        checks.push({ matcher, actual, expected: structuredClone(expected) });
      };

      return {
        toBe: (expected) => {
          pushCheck('toBe', expected);
        },
        toBeNull: () => {
          pushCheck('toBeNull');
        },
        toBeUndefined: () => {
          pushCheck('toBeUndefined');
        },
        toMatchObject: (expected) => {
          checks.push({ matcher: 'toMatchObject', actual, expected: structuredClone(expected) });
        },
        toStrictEqual: (expected) => {
          pushCheck('toStrictEqual', expected);
        },
        not: {
          toBe: (expected) => {
            pushCheck('toBeDifferent', expected);
          },
        },
      };
    },
  });

  return checks;
}
