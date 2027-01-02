interface DeleteArgs {
  readonly kind: 'parsed';

  // each feature or effect that goes, all at once
  readonly asked: ReadonlyArray<string>;
  readonly isApplying: boolean;
  readonly hasJourneys: boolean;
}

interface Refused {
  readonly kind: 'refused';
  readonly message: string;
}

// Reads what comes after `--delete`. A removal from the working copy runs no check, so it plays no
// journey.
export function parseDeleteArgs(args: ReadonlyArray<string>): DeleteArgs | Refused {
  const asked = args.filter((arg) => !arg.startsWith('--'));
  const flags = args.filter((arg) => arg.startsWith('--'));
  const [flag] = flags;

  if (flags.length > 1 || (flag !== undefined && flag !== '--apply' && flag !== '--journeys')) {
    return {
      kind: 'refused',
      message: `Expected --apply, --journeys or nothing beside the names, not ${flags.join(' ')}.`,
    };
  }

  return {
    kind: 'parsed',
    asked,
    isApplying: flag === '--apply',
    hasJourneys: flag === '--journeys',
  };
}
