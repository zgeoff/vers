export const DEPLOY_BOUNDS = {
  // flyctl's own wait for each machine to start and turn healthy, after which it rolls back itself
  waitTimeoutMinutes: 3,

  // app-web's probes at worst: two request probes through every retry and two Lighthouse runs
  probeBudgetMinutes: 4,

  // the release record after the probes pass: one flyctl image read and one database write
  releaseRecordMinutes: 2,

  // a flyctl that outlives its own wait gets SIGINT, which runs flyctl's ctrl-c rollback
  interruptAfterMinutes: 10,
  interruptGraceMinutes: 2,

  // finishing a cutover that flyctl left half done: a few routing calls, a 10 s drain and the blue
  // destroys, each with short retries
  cutoverFinishMinutes: 2,

  // the wait for every machine to report the deployed SHA: ten fleet reads 3 s apart
  deployedSHAWaitMinutes: 1,
} as const;
