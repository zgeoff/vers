export type Name = string;

export type AccountID = string;

export type AvatarID = string;

export type ItemID = string;

export type ItemClass = Name;

export interface Mark {
  readonly name: Name;
  readonly grantID: string;
}

export type Economy = string;

export interface CountedContent {
  readonly name: Name;
  readonly title: string;
  readonly trades: boolean;
  readonly most: number;
}
