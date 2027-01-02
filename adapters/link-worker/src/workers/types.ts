export interface WorkerState {
  readonly kind: 'failed' | 'ready' | 'silent' | 'starting';
  readonly why: string | null;
}

export interface WorkerStates {
  readonly game: WorkerState;
  readonly features: WorkerState;
}
