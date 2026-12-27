export type DeriveKey = (root: Uint8Array, avatarID: string, subjectID: string) => Uint8Array;

export interface RollStream {
  readonly rollRange: (min: number, max: number) => number;
}
