import type { FleetImage } from '../deploy/types';

interface RegistrationInput {
  readonly fleetImage: FleetImage | null;

  // why the replay service runs other code than this checkout, or null when it runs the same
  readonly staleReason: string | null;
}

export function findRegistrationFault(input: Readonly<RegistrationInput>): string | null {
  if (input.staleReason !== null) {
    return `its image holds another engine than this checkout: ${input.staleReason}; deploy it first`;
  }

  if (input.fleetImage === null) {
    return 'its machines run no single image; deploy it first';
  }

  return null;
}
