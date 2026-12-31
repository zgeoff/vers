import type { VerificationType } from '@vers/accounts-contract';

export interface NewVerification {
  readonly expiresAt?: Date | null | undefined;
  readonly period?: number | undefined;
  readonly target: string;
  readonly type: VerificationType;
}

export interface EmptyErrorPayload {
  readonly data: Record<string, never>;
}
