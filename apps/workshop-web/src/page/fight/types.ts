export interface Spot {
  readonly atSeconds: number;

  // how many of the fight's moments have happened, because several can share a time
  readonly count: number;
}
