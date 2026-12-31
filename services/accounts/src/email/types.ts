interface EmailBody {
  readonly html: string;
  readonly plainText: string;
}

interface EmailMessage extends EmailBody {
  readonly idempotencyKey: string;
  readonly subject: string;
  readonly to: string;
}

export interface EmailClient {
  readonly sendEmail: (message: EmailMessage) => Promise<unknown>;
}

interface AccountParts {
  readonly email: string;
}

interface ResetParts {
  readonly resetURL: string;
}

interface VerificationParts {
  readonly verificationCode: string;
  readonly verificationURL: string;
}

interface ChangeParts extends VerificationParts {
  readonly newEmail: string;
}

export interface EmailTemplates {
  readonly renderChangeEmailNotificationEmail: () => EmailBody;
  readonly renderChangeEmailVerificationEmail: (parts: ChangeParts) => EmailBody;
  readonly renderExistingAccountEmail: (parts: AccountParts) => EmailBody;
  readonly renderPasswordChangedEmail: (parts: AccountParts) => EmailBody;
  readonly renderResetPasswordEmail: (parts: ResetParts) => EmailBody;
  readonly renderWelcomeEmail: (parts: VerificationParts) => EmailBody;
}

interface EmailClientConfig {
  readonly apiKey: string;
  readonly from: string;
}

export interface Mail extends EmailTemplates {
  readonly createEmailClient: (config: EmailClientConfig) => EmailClient;
}
