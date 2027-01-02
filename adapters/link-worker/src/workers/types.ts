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
