export const serviceCallers = {
  submit: ['features'],
  readHold: ['features'],
  listHolds: ['features'],
  readItems: ['features'],
  readAccount: ['features'],
  listGear: ['features'],
  readCompletion: ['features'],
  readReports: ['features'],
  readAccountID: ['accounts', 'features'],
} as const;
