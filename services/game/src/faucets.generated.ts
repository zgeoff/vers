export const faucets = {
  crafting: [],
  guild: [],
  quests: [
    { name: 'gold', amount: 1_000_000 },
    { name: 'wolf-hunt', amount: 1_000_000 },
  ],
  shop: [{ name: 'gold', amount: 1_000_000 }],
  trading: [],
} as const;

export const retired = [] as const;
