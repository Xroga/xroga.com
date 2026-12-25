// Which key a press or a typed text actually dispatches, for the confirmation gate and policy layer 2.
// The classification follows the key Puppeteer sends, not the name the agent wrote: its US layout sends Enter for
// "Enter", "NumpadEnter", "\r" and "\n", and Space for "Space" and " ".

export type KeyMode = 'activate' | 'enter' | 'none';

/** The element a key goes to, as far as the gate cares. */
export interface KeyElement {
  tag: string;
  type: string;
  contentEditable?: boolean;
}

/** True on a Mac, where the shortcut modifier is Command (Meta), not Control. */
export function onMac(): boolean {
  const nav = (globalThis as { navigator?: { userAgentData?: { platform?: string }; platform?: string } }).navigator;
  return /mac|iphone|ipad/i.test(nav?.userAgentData?.platform ?? nav?.platform ?? '');
}

/** The shortcut modifier under the names other tools use: Mod, ControlOrMeta, CmdOrCtrl, CommandOrControl. It is Meta on a Mac and Control elsewhere. */
const SHORTCUT = /^(?:mod|controlormeta|cmdorctrl|commandorcontrol|ctrlorcmd|controlorcommand)$/i;

/**
 * The names people and models write for keys, as the browser names them: "Control+Left" is ArrowLeft with Control, "Ctrl" is Control, "Esc" is Escape.
 * A live run refused "Control+Left" as an unknown key (2026-12-22, Google Sheets); a name that means one key is never a reason to fail.
 */
const KEY_ALIASES: Record<string, string> = {
  left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight', arrowup: 'ArrowUp', arrowdown: 'ArrowDown',
  ctrl: 'Control', control: 'Control', cmd: 'Meta', command: 'Meta', meta: 'Meta', win: 'Meta', windows: 'Meta', super: 'Meta', option: 'Alt', opt: 'Alt', alt: 'Alt', shift: 'Shift',
  esc: 'Escape', escape: 'Escape', del: 'Delete', delete: 'Delete', ins: 'Insert', insert: 'Insert', return: 'Enter', enter: 'Enter', tab: 'Tab', backspace: 'Backspace', bksp: 'Backspace',
  pgup: 'PageUp', pageup: 'PageUp', pgdn: 'PageDown', pgdown: 'PageDown', pagedown: 'PageDown', home: 'Home', end: 'End', space: ' ', spacebar: ' ',
};
export function keyName(part: string): string {
  if (part === ' ') return ' ';
  const alias = KEY_ALIASES[part.toLowerCase()];
  if (alias) return alias;
  if (/^f([1-9]|1[0-2])$/i.test(part)) return part.toUpperCase();
  return part;
}

/** A chord split as the page port presses it: parts trimmed, empty parts dropped, the last part is the key. A shortcut modifier name is turned into what this computer uses. */
export function splitChord(keys: string, mac: boolean = onMac()): { modifiers: string[]; key: string } {
  const parts = keys
    .split('+')
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => (SHORTCUT.test(p) ? (mac ? 'Meta' : 'Control') : keyName(p)));
  const key = parts.pop() ?? '';
  return { modifiers: parts, key };
}

/** The key Puppeteer dispatches for a key name or a typed character, as far as the gate cares. */
export function dispatchedKey(key: string): string {
  if (key === 'Enter' || key === 'NumpadEnter' || key === '\r' || key === '\n') return 'Enter';
  if (key === ' ' || key === 'Space') return 'Space';
  if (key === '\t') return 'Tab';
  return key;
}

/**
 * Whether releasing a key is what activates: Space clicks a button, a checkbox, a radio or a summary on keyup, where
 * Enter acts on keydown. What the release does is decided when it arrives, after the keydown's handlers ran.
 */
export function releaseActivates(key: string): boolean {
  return dispatchedKey(key) === 'Space';
}

const BUTTON_TYPES = ['button', 'submit', 'image', 'reset'];
const TOGGLE_TYPES = ['checkbox', 'radio'];

/**
 * What a pressed key does to an element. Enter in an input (a checkbox or radio included), a select or a textarea
 * may submit its form; Enter or Space on a button, link or any other element activates it; Space toggles a checkbox
 * or radio; Space in a field or textarea is text. Errs toward a prompt: a false positive costs one question.
 */
export function keyMode(key: string, el: KeyElement): KeyMode {
  const k = dispatchedKey(key);
  if (k !== 'Enter' && k !== 'Space') return 'none';
  const button = el.tag === 'input' && BUTTON_TYPES.includes(el.type);
  if ((el.tag === 'input' && !button) || el.tag === 'select' || el.tag === 'textarea') {
    if (k === 'Enter') return 'enter';
    return el.tag === 'input' && TOGGLE_TYPES.includes(el.type) ? 'activate' : 'none';
  }
  return 'activate';
}

/**
 * The key in a typed text that can submit or activate: typing presses a key for every character the layout knows,
 * so "\n" or "\r" is Enter and " " is Space. Enter is returned before Space.
 */
export function typedKey(text: string): 'Enter' | 'Space' | null {
  if (/[\r\n]/.test(text)) return 'Enter';
  if (text.includes(' ')) return 'Space';
  return null;
}

const STRENGTH: Record<KeyMode, number> = { none: 0, activate: 1, enter: 2 };

/**
 * What typing a text (then Enter, with submit) does to an element. Typed keys in a textarea or a contenteditable
 * only edit it; elsewhere they count as presses. The stronger mode wins when both apply.
 */
export function typedMode(text: string, submit: boolean, el: KeyElement): KeyMode {
  const typed = typedKey(text);
  const editsText = el.tag === 'textarea' || !!el.contentEditable;
  const fromText = typed && !editsText ? keyMode(typed, el) : 'none';
  const fromSubmit = submit ? keyMode('Enter', el) : 'none';
  return STRENGTH[fromSubmit] >= STRENGTH[fromText] ? fromSubmit : fromText;
}
