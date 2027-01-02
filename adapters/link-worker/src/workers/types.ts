import type { z } from 'zod';
import type { TroubleMessageSchema } from './trouble-message-schema';

export interface WorkerState {
  readonly kind: 'failed' | 'ready' | 'silent' | 'starting';
  readonly why: string | null;
}

export interface WorkerStates {
  readonly game: WorkerState;
  readonly features: WorkerState;
}

export type TroubleMessage = z.infer<typeof TroubleMessageSchema>;

export interface StateReports {
  // why the game can't play, and null when it can
  readonly writeTrouble: (trouble: TroubleMessage['trouble']) => void;
  readonly recordFault: (fault: unknown) => void;
}
