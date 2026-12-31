import type { PlayPorts } from '../types';

// Reads a rules file as whoever is signed in: every account gets the same one, by its hash.
export function createRulesSource(ports: Pick<PlayPorts, 'openGame' | 'session'>) {
  const readSource = async (fileHash: string): Promise<string | null> => {
    const session = await ports.session.readSession();

    if (!session) {
      return null;
    }

    const answer = await ports.openGame(session.accountID).readRulesFile({ fileHash });

    return answer.kind === 'answered' ? answer.value.source : null;
  };

  return readSource;
}
