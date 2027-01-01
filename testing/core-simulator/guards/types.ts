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
  readonly stdout: string;
  readonly failure: Failure | null;
}

export interface Runs {
  readonly whole: TestRun;
  readonly patched: TestRun;

  // the source line of the test file that failed with the guard out, and its error
  readonly failure: Failure | null;
}
