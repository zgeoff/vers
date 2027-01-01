// the player that the web service acts for, or nulls for a call before anyone has signed in
export interface ActingContext {
  readonly actingSessionID: string | null;
  readonly actingUserID: string | null;
}
