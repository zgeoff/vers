import type { Plan } from '@vers/play/contract';

export type RunChoice = Partial<Pick<Plan, 'afterDefeat' | 'atBreak'>>;
