export interface Guard {
  readonly patch: string;
  readonly file: string;
  readonly test: string;
  readonly assertion: string;
}

export interface TestRun {
  // null when the run was stopped at its time limit
  readonly exitCode: number | null;
  readonly output: string;
}
