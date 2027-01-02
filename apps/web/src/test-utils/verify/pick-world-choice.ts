const WORLDS = ['offline', 'online'] as const;

export type WorldChoice =
  | { readonly kind: 'none' }
  | { readonly kind: 'refused'; readonly message: string }
  | {
      readonly kind: 'chosen';
      readonly world: (typeof WORLDS)[number];

      // the arguments with the choice taken out, because Wringer refuses a flag that it doesn't know
      readonly args: ReadonlyArray<string>;
    };

// Reads which world `up` starts the simulator in, from the arguments of `bun verify`.
export function pickWorldChoice(args: ReadonlyArray<string>): WorldChoice {
  const index = args.findIndex((arg) => arg === '--world' || arg.startsWith('--world='));

  if (index === -1) {
    return { kind: 'none' };
  }

  if (args[0] !== 'up') {
    return { kind: 'refused', message: 'Only `up` takes --world.' };
  }

  const flag = args[index] ?? '';
  const isJoined = flag.includes('=');
  const given = isJoined ? flag.slice('--world='.length) : args[index + 1];
  const world = WORLDS.find((name) => name === given);

  if (!world) {
    return { kind: 'refused', message: 'Give --world offline or online.' };
  }

  const length = isJoined ? 1 : 2;

  return { kind: 'chosen', world, args: args.toSpliced(index, length) };
}
