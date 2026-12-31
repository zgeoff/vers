import type { SQLiteFile } from '@vers/sqlite';

export interface TestFileDeps {
  readonly file: SQLiteFile;
}

export interface StoredUser {
  readonly createdAt: Date;
  readonly email: string;
  readonly id: string;
  readonly name: string;
  readonly passwordHash: string | null;
  readonly passwordResetToken: string | null;
  readonly passwordResetTokenExpiresAt: Date | null;
  readonly passwordVersion: number;
  readonly updatedAt: Date;
  readonly username: string;
}

export interface StoredSession {
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly id: string;
  readonly ipAddress: string;
  readonly previousRefreshToken: string | null;
  readonly refreshToken: string | null;
  readonly rotationGraceUntil: Date | null;
  readonly updatedAt: Date;
  readonly userID: string;
  readonly verified: boolean;
}

export interface StoredPendingTransaction {
  readonly action: string;
  readonly attempts: number;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly id: string;
  readonly ipAddress: string;
  readonly sessionID: string | null;
  readonly target: string;
}

export interface StoredGrant {
  readonly action: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly sessionID: string | null;
  readonly target: string;
  readonly tokenHash: string;
}

export interface StoredVerification {
  readonly algorithm: string;
  readonly charSet: string;
  readonly createdAt: Date;
  readonly digits: number;
  readonly expiresAt: Date | null;
  readonly id: string;
  readonly lastVerifiedAt: Date | null;
  readonly lastVerifiedCode: string | null;
  readonly period: number;
  readonly secret: string;
  readonly target: string;
  readonly type: string;
}
