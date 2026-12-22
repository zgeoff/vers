import type { RouterContractClient } from '@orpc/contract';
import type { WorkerContract } from '../worker/worker-contract';

export type WorkerClient = RouterContractClient<WorkerContract>;
