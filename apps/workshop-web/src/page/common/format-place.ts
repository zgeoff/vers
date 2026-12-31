interface Place {
  readonly activity: string;
  readonly pool: string;
  readonly difficulty: number;
}

export function formatPlace(place: Place): string {
  return `${place.activity}, ${place.pool}, difficulty ${place.difficulty}`;
}
