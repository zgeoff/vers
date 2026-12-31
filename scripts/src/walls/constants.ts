export const owners = {
  'game.db': ['play', 'ledger', 'reports'],
  'features.db': ['feature'],
  'accounts.db': ['accounts'],
  'save.db': ['save'],
  'play.db': ['device'],
};

export const rowTypePaths: Readonly<Record<string, string>> = {
  accounts: 'services/accounts/src/tables/accounts.generated.ts',
  feature: 'modules/feature/src/tables/feature.generated.ts',
  ledger: 'modules/ledger/src/tables/ledger.generated.ts',
  play: 'modules/play/src/tables/play.generated.ts',
  reports: 'modules/play/src/tables/reports.generated.ts',
  save: 'modules/local-game/src/tables/save.generated.ts',
};
