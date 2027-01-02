interface Generated<T> {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
}

export interface AccountsTables {
  accounts_app_codes: {
    code_hash: string;
    session_id: string;
    app_session_id: string | null;
    redirect_address: string;
    challenge: string;
    expires_at_ms: number;
  };
  accounts_emails: {
    id: string;
    name: string;
    payload_json: string;
    failures: number;
    due_at_ms: number;
    created_at_ms: number;
  };
  accounts_pending_transactions: {
    id: string;
    action: string;
    target: string;
    ip_address: string;
    session_id: string | null;
    attempts: number;
    expires_at_ms: number;
    created_at_ms: number;
  };
  accounts_sessions: {
    id: string;
    user_id: string;
    ip_address: string;
    verified: number;
    refresh_token: string | null;
    previous_refresh_token: string | null;
    rotation_grace_until_ms: number | null;
    expires_at_ms: number;
    created_at_ms: number;
    updated_at_ms: number;
    kind: Generated<string>;
  };
  accounts_step_up_grants: {
    token_hash: string;
    action: string;
    target: string;
    session_id: string | null;
    expires_at_ms: number;
    created_at_ms: number;
  };
  accounts_users: {
    id: string;
    email: string;
    username: string;
    name: string;
    password_hash: string | null;
    password_version: number;
    password_reset_token: string | null;
    password_reset_token_expires_at_ms: number | null;
    created_at_ms: number;
    updated_at_ms: number;
  };
  accounts_verifications: {
    id: string;
    type: string;
    target: string;
    secret: string;
    algorithm: string;
    digits: number;
    period: number;
    char_set: string;
    expires_at_ms: number | null;
    last_verified_code: string | null;
    last_verified_at_ms: number | null;
    created_at_ms: number;
  };
}
