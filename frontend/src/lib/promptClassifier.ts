/** Mirror backend prompt classifier for UI routing */

const GREETING =
  /^(hi|hello|hey|yo|sup|hola|howdy|what'?s\s*up|good\s+(morning|afternoon|evening)|gm|gn)\b[!.,?\s]*$/i;

const TRIVIAL =
  /^(thanks|thank\s*you|thx|ok|okay|k|yes|no|yep|nope|bye|goodbye|see\s*ya|cool|nice|got\s*it)\b[!.,?\s]*$/i;

const BUILD_INTENT =
  /\b(build|building|create|creating|make|making|generate|deploy|code|debug|fix|website|blog|portfolio|app|video|image|scrape|automate|research|script|api|game|3d|landing)\b/i;

export function isTrivialPrompt(prompt: string): boolean {
  const t = prompt.trim();
  if (!t) return true;
  if (t.length <= 24 && (GREETING.test(t) || TRIVIAL.test(t))) return true;
  return false;
}

/** A greeting or thanks, which needs nothing said before it. "Yes", "no" and "ok" answer something, so they are never cut off from it. */
export function opensConversation(prompt: string): boolean {
  const t = prompt.trim();
  return !t || (t.length <= 24 && (GREETING.test(t) || /^(thanks|thank\s*you|thx|bye|goodbye|see\s*ya)\b[!.,?\s]*$/i.test(t)));
}

export function isSimpleChat(prompt: string): boolean {
  const t = prompt.trim();
  if (isTrivialPrompt(t)) return true;
  if (t.length > 200) return false;
  if (BUILD_INTENT.test(t)) return false;
  return true;
}

export function isTrivialConversation(userText: string, aiText?: string): boolean {
  if (isTrivialPrompt(userText)) return true;
  if (userText.trim().length < 30 && !BUILD_INTENT.test(userText)) return true;
  if (aiText && isTrivialPrompt(userText) && aiText.length < 120) return true;
  return false;
}
