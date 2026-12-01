/**
 * Nothing leaves the workspace unless the person asked for it. A build is made and previewed first; it is written to
 * GitHub or put online only when the request asks to publish, or when the person already chose a destination.
 * A request this cannot read is treated as preview only, which never sends anything anywhere.
 */
const PUBLISH_REQUEST = /\b(?:deploy|deployed|deployment|publish|published|go(?:es|ing)? live|make (?:it|this|the (?:site|app|website)) live|put (?:it|this) (?:live|online)|(?:push|upload|commit|save)\b[^.\n]{0,40}\bgithub|(?:on|to) vercel)\b|ڈیپلائے|پبلش|لائیو کر|डिप्लॉय|पब्लिश|लाइव कर/iu;
const REFUSAL = /\b(?:do not|don['’]?t|dont|no need to|without)\s+(?:\w+\s+){0,2}?(?:deploy\w*|publish\w*|push\w*|upload\w*)[^.,;\n]*/giu;

export function wantsPublishing(request: { prompt: string; targetRepo?: string; hostingProject?: string }): boolean {
  if (request.targetRepo?.trim() || request.hostingProject?.trim()) return true;
  return PUBLISH_REQUEST.test(request.prompt.replace(REFUSAL, ' '));
}

/** What a finished build that was not asked to publish says about itself. */
export const PREVIEW_READY = {
  statusLabel: 'Ready to preview',
  statusMessage: 'Built. Preview it here, and ask to publish when you want it online.',
  nextSteps: ['Say “deploy it” to put it online with Vercel. You can add your own domain after that.', 'Choose one of your GitHub repositories to keep the code in your own account.'],
};
