interface EndSessionParts {
  readonly session: {
    readonly read: () => Promise<{ readonly accountID: string } | null>;
    readonly write: (accountID: string | null) => Promise<void>;
  };
  readonly sendSignOut: (accountID: string) => Promise<boolean>;
  readonly openHome: () => void;
}

// Ends the site's session once the device has left the account. The account saved here goes first, so
// a reload signs in afresh when the site doesn't answer. One that another tab signed in to since
// stays.
export async function endSiteSession(parts: EndSessionParts, accountID: string): Promise<boolean> {
  const saved = await parts.session.read();

  if (saved?.accountID === accountID) {
    await parts.session.write(null);
  }

  const hasEnded = await parts.sendSignOut(accountID);

  if (hasEnded) {
    parts.openHome();
  }

  return hasEnded;
}
