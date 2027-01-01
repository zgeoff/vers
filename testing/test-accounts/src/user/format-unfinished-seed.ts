interface UnfinishedSeed {
  readonly email: string;
  readonly origin: string;
  readonly reason: string;
}

export function formatUnfinishedSeed(seed: UnfinishedSeed): string {
  return `${seed.reason}\n${seed.email} exists, and may have no avatar; before you seed it again, run qa:reset --origin ${seed.origin} --user ${seed.email} --all`;
}
