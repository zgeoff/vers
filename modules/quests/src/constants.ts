import type { Quest } from './types';

export const QUESTS: ReadonlyArray<Quest> = [
  {
    questID: 'five-wolves',
    title: 'Kill 5 wolves',
    gold: 25,
    task: { kind: 'kills', enemy: 'wolf', amount: 5 },
  },
  {
    questID: 'five-claws',
    title: 'Hand in 5 wolf claws',
    gold: 25,
    task: { kind: 'hand-in', name: 'wolf-claw', amount: 5, mark: null },
  },
  {
    questID: 'ten-wolves',
    title: 'Kill 10 wolves',
    gold: 50,
    task: { kind: 'kills', enemy: 'wolf', amount: 10 },
  },
  {
    questID: 'wolf-hunt',
    title: "Bring back a wolf's head",
    gold: 100,
    task: { kind: 'hand-in', name: 'wolf-head', amount: 1, mark: 'wolf-hunt' },
  },
];
