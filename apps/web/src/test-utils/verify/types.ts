import type { E2EOptions } from '../types';

export interface SignUp extends E2EOptions {
  // the site's address, when it isn't the one that the config sets
  readonly origin?: string;
  readonly email: string;
  readonly password: string;
  readonly username: string;

  // where the sign-up ends, when it isn't the site's own choice
  readonly returnPath?: string;
}
