const titles = [
  { id: 'weapon', title: 'Weapon' },
  { id: 'body-armour', title: 'Body armour' },
];

// The published content as the wipe-7 migration leaves it. A migration never imports today's code, so
// this copies what it changes. The release checks the live content through it before the deploy,
// because the game migrates its content only once the new image starts.
export function buildUpgradedContent(document: object): object {
  if (!hasOldGear(document)) {
    return document;
  }

  const { slots, startingWeapon, ...rest } = document.gear;
  const named = titles.filter((slot) => slots.some((rule) => rule.slot === slot.id));

  return {
    ...document,
    gear: {
      ...rest,
      slots: named.map((slot) => ({
        id: slot.id,
        title: slot.title,
        takes: slots.filter((rule) => rule.slot === slot.id).map((rule) => rule.class),
        emptyLines: slot.id === 'weapon' ? startingWeapon : [],
      })),
    },
  };
}

interface OldSlot {
  readonly class: string;
  readonly slot: string;
}

function hasOldGear(document: object): document is {
  readonly gear: { readonly slots: ReadonlyArray<OldSlot>; readonly startingWeapon: unknown };
} {
  return (
    'gear' in document &&
    typeof document.gear === 'object' &&
    document.gear !== null &&
    'startingWeapon' in document.gear &&
    'slots' in document.gear &&
    Array.isArray(document.gear.slots)
  );
}
