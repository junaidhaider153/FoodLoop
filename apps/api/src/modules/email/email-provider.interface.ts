export const EMAIL_PROVIDER = Symbol("EMAIL_PROVIDER");

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailProvider {
  send(message: SendEmailInput): Promise<void>;
}
