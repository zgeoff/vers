export interface InfraStackResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface PulumiPlanStep {
  readonly op: string;
  readonly urn: string;
}

interface PulumiDiagnostic {
  readonly severity: string;
  readonly message: string;
}

export interface PulumiPlan {
  readonly steps: ReadonlyArray<PulumiPlanStep>;
  readonly diagnostics: ReadonlyArray<PulumiDiagnostic>;
}
