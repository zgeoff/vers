interface Place {
  readonly activity: string;
  readonly stage: number;
  readonly pool: string;
  readonly difficulty: number;
}

export function formatPlace(place: Place): string {
  return `${place.activity}, stage ${place.stage}, ${place.pool}, difficulty ${place.difficulty}`;
}
