import type { InfraOutcome } from './types';

// a held plan waits for a person, who applies it as the infra runbook says
export function pickInfraOutcome(holds: ReadonlyArray<string>): InfraOutcome {
  return holds.length === 0 ? 'apply' : 'held';
}
