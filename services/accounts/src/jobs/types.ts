import type * as z from 'zod';

export interface JobDef<TPayload extends object = object> {
  readonly schema: z.ZodType<TPayload>;
  readonly retryLimit: number;
  readonly retryDelayMs: number;
}

export type JobDefs = Readonly<Record<string, JobDef>>;

export type JobPayloads = Readonly<Record<string, object>>;

export type JobDefMap<TPayloads extends JobPayloads> = {
  readonly [TName in keyof TPayloads]: JobDef<TPayloads[TName]>;
};

// each attempt is a trace of its own, because no request waits for it
export type RunInTrace = (name: string, run: () => Promise<void>) => Promise<void>;

export type JobPayloadsOf<TDefs extends JobDefs> = {
  readonly [TName in keyof TDefs]: z.output<TDefs[TName]['schema']>;
};
