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

export interface Failure {
  readonly line: string;
  readonly error: string;
}

export interface PatchedRun {
  readonly run: TestRun;

  // what the test and the services it starts printed, beside the test results in the run's output
  readonly stdout: string;
  readonly failure: Failure | null;
}
