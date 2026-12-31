// what a rules file of this format needs, and content published before it lacks
const gear = {
  slots: [
    { class: 'sword', slot: 'weapon' },
    { class: 'body-armour', slot: 'body-armour' },
  ],
  startingWeapon: [{ stat: 'fight/damage', amount: 1000 }],
  skills: [
    { id: 'weapon', title: 'Swing', damageMilli: 14_000, attackMs: 1250 },
    { id: 'heavy-swing', title: 'Heavy swing', damageMilli: 30_000, attackMs: 2500 },
  ],
};

// The published content as the wipe-5 migration leaves it. A migration never imports today's code, so
// this copies what it adds. The release checks the live content through it before the deploy,
// because the game migrates its content only once the new image starts.
export function buildUpgradedContent<Document extends object>(document: Document): Document {
  return 'gear' in document ? document : { ...document, gear };
}
