import { expect, test } from 'bun:test';
import { pickWorldChoice } from './pick-world-choice';

test.each([
  [['up'], { kind: 'none' }],
  [['simulator', 'read-steps'], { kind: 'none' }],
  [['up', '--world', 'offline'], { kind: 'chosen', world: 'offline', args: ['up'] }],
  [
    ['up', '--restart', '--world=online', '--target', 'simulator'],
    { kind: 'chosen', world: 'online', args: ['up', '--restart', '--target', 'simulator'] },
  ],
  [['up', '--world'], { kind: 'refused', message: 'Give --world offline or online.' }],
  [['up', '--world', 'mars'], { kind: 'refused', message: 'Give --world offline or online.' }],
  [['down', '--world', 'offline'], { kind: 'refused', message: 'Only `up` takes --world.' }],
] as const)('it reads the world from %j', (args, choice) => {
  expect(pickWorldChoice(args)).toStrictEqual(choice);
});
