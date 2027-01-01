export interface RunOutcome {
  readonly kind: 'cleared' | 'fell';
  readonly nodeID: string;

  // null once the device has dropped the fight, and the reward says it
  readonly xp: number | null;
  readonly entryID: string;

  // the device drops a fight that the player has seen once it is paid
  readonly state: 'lost' | 'paid' | 'stored' | 'unsent';
}
