export interface QAUser {
  readonly avatarName: string;
  readonly email: string;
  readonly name: string;
  readonly username: string;
}

export type QAUserRefusal =
  | 'invalid-avatar-name'
  | 'invalid-name'
  | 'invalid-username'
  | 'outside-qa-domain';
