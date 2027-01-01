interface Saved {
  readonly write: {
    readonly links: ReadonlyArray<
      | {
          readonly kind: 'entry';
          readonly entry: {
            readonly id: string;
            readonly previousID: string;
            readonly role: string;
          };
        }
      | { readonly kind: 'step' }
    >;
  };
}

// The entry that ended the fight which `openID` started, or null while it is open. Another device may save
// play of its own in between, so this follows the chain.
export function collectCloseAfter(commits: ReadonlyArray<Saved>, openID: string): string | null {
  const reached = new Set([openID]);

  for (const commit of commits) {
    for (const link of commit.write.links) {
      if (link.kind === 'entry' && reached.has(link.entry.previousID)) {
        if (link.entry.role === 'closes') {
          return link.entry.id;
        }

        reached.add(link.entry.id);
      }
    }
  }

  return null;
}
