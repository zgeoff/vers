export interface ActingContext {
  readonly actingSessionID: string | null;
  readonly actingUserID: string | null;
}

// each try of an email is a trace of its own, because no request waits for it
export type RunInTrace = (name: string, run: () => Promise<void>) => Promise<void>;
