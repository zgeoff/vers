export function buildChain() {
  const fact = {
    kind: 'revealed-node',
    id: '0_0',
    contentsRoll: 7,
    seed: '000102030405060708090a0b0c0d0e0f',
  } as const;

  const opening = {
    id: 'a8877c41462e3a77185598f128c8f038bd526d15b18d15a9599f470904c68469',
    avatarID: 'avatar1',
    historyID: 'history1',
    previousID: 'history1',
    version: 7,
    kind: 'open-stage',
    role: 'opens',
    body: { run: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' }, marks: [] },
    facts: [
      {
        id: 'revealed-node:0_0',
        hash: 'd3c39b432af9fc214d39df0cc5fa822d79b26a9ecd515751b53021a27d50bd45',
      },
      {
        id: 'revealed-node:1_0',
        hash: '0ee7dc8ca06672ea9a979dce91c0784e811eddf8eced667a7ae22ad844fef681',
      },
    ],
    playedMs: 5000,
    result: '7291039f1fa95500500e6b3ff60cdf7fdf4ae428b2eae60e14088cf496c93755',
    stated: {
      core: { xp: 0, playedMs: 5000 },
      puts: [
        { key: { kind: 'node', id: '0_0' }, value: { starts: 1, isCleared: false, shape: 1 } },
        { key: { kind: 'node', id: '1_0' }, value: { starts: 1, isCleared: false, shape: 1 } },
      ],
      pay: null,
    },
    deviceAtMs: 12_345,
  } as const;

  const state = {
    atMs: 1200,
    drops: [{ enemy: 'wolf', count: 1 }],
    end: 'won',
    groups: 1,
    life: [200_000],
    rng: '00000000000000000000000000000000',
    xp: 10,
  } as const;

  const step = {
    id: 'd3001a0b4d6d96da942005a84440608ed84a35ec4e7cb1d0942610931af800ce',
    openEntryID: 'a8877c41462e3a77185598f128c8f038bd526d15b18d15a9599f470904c68469',
    previousID: 'a8877c41462e3a77185598f128c8f038bd526d15b18d15a9599f470904c68469',
    atMs: 1200,
    result: 'bd352ac93a1d6ba3ed0cb7a121bf1a321a734d6c50786c1eebd095a5f8044032',
  } as const;

  const closing = {
    id: '19aecdc1c9d9c8c329bb34cfce9a951858722721762a45e1499a03e8e296c84a',
    avatarID: 'avatar1',
    historyID: 'history1',
    previousID: 'a8877c41462e3a77185598f128c8f038bd526d15b18d15a9599f470904c68469',
    version: 7,
    kind: 'close-stage',
    role: 'closes',
    body: {
      stageID: '0_0:0:0',
      lastStepID: 'd3001a0b4d6d96da942005a84440608ed84a35ec4e7cb1d0942610931af800ce',
      end: 'ended',
      atMs: 1200,
    },
    facts: [],
    playedMs: 1200,
    result: 'cff8208759965d188796e510f9d237a11cfbdadce41cd799eb8406b880aec893',
    stated: {
      core: { xp: 35, playedMs: 6200 },
      puts: [],
      pay: { drops: [{ enemy: 'wolf', count: 1 }], figures: [], marks: [] },
    },
    deviceAtMs: 13_545,
  } as const;

  return { opening, closing, step, state, fact };
}
