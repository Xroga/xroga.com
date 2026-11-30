/** The icon for a flow step whose writer chose none: what happens in it, read from its title first. Only a fallback. */
const MEANINGS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:refund|revers|rollback|retry|repeat|again)/i, 'rotate-ccw'],
  [/\b(?:fail|error|declin|reject|cancel|block|denied)/i, 'circle-x'],
  [/\b(?:pay|paid|payment|invoice|charge|billing|checkout)/i, 'credit-card'],
  [/\b(?:repl|respon|message|chat|sms|whatsapp|notify buyer)/i, 'message-circle'],
  [/\b(?:e-?mail|inbox|newsletter)/i, 'mail'],
  [/\b(?:secur|signature|verif|auth|permission|login|sign.?in)/i, 'shield-check'],
  [/\b(?:check|review|status|inspect|test|validat|audit|decision)/i, 'search-check'],
  [/\b(?:success|done|complete|confirm|approve|finish)/i, 'circle-check'],
  [/\b(?:ship|deliver|dispatch|courier)/i, 'truck'],
  [/\b(?:order|cart|buy|purchase|shop)/i, 'shopping-cart'],
  [/\b(?:wait|delay|timer|schedule|reminder|hold|later)/i, 'clock'],
  [/\b(?:notif|alert|remind)/i, 'bell'],
  [/\b(?:webhook|trigger|event|fire|automat)/i, 'zap'],
  [/\b(?:database|store|save|record|data|log)/i, 'database'],
  [/\b(?:deploy|publish|launch|release|go.?live)/i, 'rocket'],
  [/\b(?:build|code|develop|compile)/i, 'code'],
  [/\b(?:upload|import)/i, 'upload'],
  [/\b(?:download|export)/i, 'download'],
  [/\b(?:search|find|research|discover)/i, 'search'],
  [/\b(?:report|document|file|summary)/i, 'file-text'],
  [/\b(?:budget|price|cost|money|revenue)/i, 'wallet'],
  [/\b(?:user|customer|buyer|client|visitor|person|team)/i, 'user'],
  [/\b(?:write|draft|edit|create|design)/i, 'pencil'],
  [/\b(?:start|begin|open)/i, 'play'],
];

export function stepIcon(title: string, detail: string, branch = false): string {
  for (const text of [title, detail]) {
    const found = MEANINGS.find(([words]) => words.test(text));
    if (found) return found[1];
  }
  return branch ? 'workflow' : 'circle-dot';
}
