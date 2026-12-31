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

// The published content as the migrations of this release leave it. A release checks the live
// content before any of them has run.
export function migrateContent<Document extends object>(document: Document) {
  return { gear, ...document };
}
