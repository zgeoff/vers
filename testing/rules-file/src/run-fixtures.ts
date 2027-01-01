import { hashCanonical } from '@vers/canonical-json';
import { buildStep, hashFact, hashStageState, isEntryIntact } from '@vers/chain';
import { buildChain } from '@vers/chain/fixtures';
import type { ContentDocument, RulesFile } from '@vers/rules';
import {
  PLAY_FORMAT,
  buildChains,
  buildContent,
  checkPrevious,
  isJson,
  playChains,
  runReplay,
} from '@vers/rules/fixtures';
import { statNames } from '@vers/stats/names';

export function runFixtures(rules: RulesFile) {
  const fixture = buildChain();

  if (
    !isEntryIntact(fixture.opening) ||
    !isEntryIntact(fixture.closing) ||
    hashFact(fixture.fact) !== fixture.opening.facts[0].hash ||
    hashStageState(fixture.state) !== fixture.step.result ||
    buildStep(fixture.step).id !== fixture.step.id
  ) {
    throw new Error('Changed chain fixture');
  }

  const results = playChains(rules, buildChains());

  checkPrevious(rules, results);

  const content = buildContent();

  const stageKey = new Uint8Array([
    151, 27, 196, 207, 216, 17, 240, 242, 255, 164, 28, 50, 151, 116, 60, 217, 142, 92, 142, 156,
    225, 250, 232, 64, 91, 242, 87, 242, 152, 168, 45, 67,
  ]);

  const input = {
    content,
    stageKey,
    entryID: 'a'.repeat(64),
    place: { avatarID: 'avatar1', nodeID: '0_0', startNumber: 0, stageNumber: 0 },
    marks: [],
    drops: [{ enemy: 'wolf', count: 8 }],
  };

  const wolves = rules.rollDrops({
    ...input,
    marks: [{ name: 'wolf-hunt', grantID: 'grant' }],
    content: {
      ...content,
      counted: [
        ...content.counted,
        { name: 'wolf-head', title: 'Wolf head', most: 1, trades: false },
        { name: 'wolf-hunt', title: 'Hunt', most: 1, trades: false },
      ],
      drops: content.drops.map((group) => ({
        ...group,
        gives: [
          ...group.gives,
          {
            kind: 'count',
            name: 'wolf-head',
            least: 1,
            most: 1,
            needs: 'wolf-hunt',
            chance: 250_000,
          },
        ],
      })),
    },
  });

  const play = (name: string) => {
    const chain = results.chains.find((example) => example.input.name === name);

    if (!chain) {
      throw new Error('Missing stage fixture');
    }

    const replay = runReplay(rules, chain.input);

    if (
      JSON.stringify(chain.result) !==
      JSON.stringify([{ result: replay.opening.result }, { result: replay.closing.result }])
    ) {
      throw new Error('Stage and chain differ');
    }

    return replay;
  };

  const starter = play('starter');
  const weighted = play('weighted');
  const open = rules.readCore(weighted.opening.stated.core);

  if (!open.openStage) {
    throw new Error('Missing stage');
  }

  const stage = open.openStage;
  const varied = results.chains.find((chain) => chain.input.name === 'weighted');

  if (!varied) {
    throw new Error('Missing weighted content');
  }

  // every stat that an effect adds, so the recording holds a fight with each effect in it
  const effectLines = statNames
    .filter((stat) => !stat.startsWith('fight/'))
    .map((stat) => ({ stat, amount: stat.endsWith('/chance') ? 1_000_000 : 1400 }));

  const encounter = varied.input.content.encounter;
  const archetypes: Array<(typeof encounter.archetypes)[number]> = [];

  for (const enemy of encounter.archetypes) {
    archetypes.push({ ...enemy, lines: [...enemy.lines, ...effectLines] });
  }

  const effectContent = {
    ...varied.input.content,
    encounter: { ...encounter, archetypes },
  };

  const playEncounter = (document: ContentDocument, difficulty: number) => {
    const activity = document.activities.find((entry) => entry.id === 'map-fight');
    const [pool] = document.encounter.pools;
    const seed = stage.input.seed;

    if (!activity) {
      throw new Error('Missing activity');
    }

    const built = rules.buildEncounter({ content: document, activity, pool, difficulty, seed });
    const fight = rules.createStage({ ...stage.input, encounter: built });

    fight.advance(stage.input.maximumMs);

    return { encounter: built, outcome: fight.readOutcome() };
  };

  const encounters = [
    playEncounter(content, 1),
    playEncounter(content, 100),
    playEncounter(varied.input.content, 1),
    playEncounter(effectContent, 1),
  ];

  if (stage.input.encounter.kind !== 'waves') {
    throw new Error('Missing waves');
  }

  const waves = stage.input.encounter.waves.map((wave) =>
    wave.map((enemy) => ({
      ...enemy,
      lines: [...enemy.lines, ...effectLines],
    })),
  );

  const saved = {
    ...open,
    openStage: { ...stage, input: { ...stage.input, encounter: { kind: 'waves', waves } } },
  };

  if (!isJson(saved)) {
    throw new Error('Invalid saved stage');
  }

  const active = rules.readCore(saved).openStage;

  if (!active) {
    throw new Error('Missing effect stage');
  }

  const effect = rules.createStage(active.input);
  const effectSteps = effect.advance(active.input.maximumMs);

  const drops = rules.rollDrops({
    ...input,
    drops: [{ enemy: 'wolf', count: 2000 }],
    content: {
      ...content,
      drops: [
        {
          enemy: 'wolf',
          gives: [{ kind: 'item', name: 'rusty-sword', needs: null, chance: 1_000_000 }],
        },
      ],
    },
  });

  if (!isJson(drops) || !isJson(wolves) || drops.length !== 2000) {
    throw new Error('Incomplete drop sample');
  }

  const core = rules.createCore();

  const nodes = Array.from({ length: 8000 }, (_, index) => {
    const nodeID = `${(index % 100) - 50}_${Math.floor(index / 100) - 40}`;

    const draft = {
      kind: fixture.opening.kind,
      body: { run: { ...fixture.opening.body.run, nodeID }, marks: [], worn: {} },
    };

    const sources = {
      mapSeed: Math.imul(index, 198_491_317),
      content,
      facts: { read: () => fixture.fact },
    };

    return rules.collectReads(sources, core, draft).map((key) => key.id);
  });

  return {
    playFormat: PLAY_FORMAT,
    results,
    wolves,
    starter,
    weighted,
    encounters,
    effectSteps,
    effectOutcome: effect.readOutcome(),
    dropHash: hashCanonical('drops', drops),
    mapHash: hashCanonical('nodes', nodes),
  };
}
