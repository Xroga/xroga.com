/**
 * Public search results and earlier replies often show examples such as "Authorization: Bearer TOKEN". The model
 * egress policy refuses any request holding such text, which used to fail the whole answer. The matching sentences are
 * left out before the request is built; the egress policy itself still checks everything that is sent.
 */
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';

const LEFT_OUT = '[key hidden]';

export function withoutCredentialLines(text: string): string {
  if (!containsCredentialSecretText(text)) return text;
  const kept = text.split(/(\n|(?<=[.!?])[ \t]+)/)
    .map(part => {
      if (!containsCredentialSecretText(part)) return part;
      // Mask the key and keep the words around it; a sentence that still matches is replaced whole.
      const masked = part.replace(/(\bBearer\s+)\S+/gi, `$1${LEFT_OUT}`)
        .split(/(\s+)/).map(word => containsCredentialSecretText(word) ? LEFT_OUT : word).join('');
      return containsCredentialSecretText(masked) ? LEFT_OUT : masked;
    }).join('');
  // Anything still matching across parts is not sent at all.
  return containsCredentialSecretText(kept) ? LEFT_OUT : kept;
}
