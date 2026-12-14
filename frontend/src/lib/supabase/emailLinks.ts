/** The account emails whose button opens /auth/confirm, and what that page says for each. */
export const EMAIL_LINKS = {
  email: { title: 'Confirm your email', subtitle: 'One click and your Xroga account is ready.', button: 'Confirm and continue' },
  invite: { title: 'Join Xroga', subtitle: 'Accept your invitation to open your account.', button: 'Accept invitation' },
  email_change: { title: 'Confirm your new email', subtitle: 'Finish changing the email on your Xroga account.', button: 'Confirm new email' },
} as const;
export type EmailLinkType = keyof typeof EMAIL_LINKS;
