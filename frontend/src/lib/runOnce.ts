/**
 * One command runs once: pressing send twice, or sending the same words from another chat or tab while they are still
 * being worked on, starts no second run (and no second charge). The claim is a browser lock, so a closed or crashed
 * tab lets go by itself. Another device is not seen.
 */

/** Short replies ("yes", "continue") mean something different in each chat, so they are only the same inside one. */
const SHORT = 25;

export const sameWords = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

export function commandKey(owner: string, chat: string, text: string, files: readonly string[] = []): string {
  const words = sameWords(text);
  const said = [words, ...files].join('\n');
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < said.length; i += 1) {
    a = Math.imul(a ^ said.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ said.charCodeAt(i), 0x85ebca6b);
  }
  return `xroga-command:${owner}:${words.length < SHORT && !files.length ? chat : ''}:${said.length}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

type Locks = Pick<LockManager, 'request'>;

/** The claim on a command: call the result when its run is over. Null when it is already running. */
export function claimCommand(key: string, locks: Locks | undefined = globalThis.navigator?.locks): Promise<(() => void) | null> {
  if (!locks) return Promise.resolve(() => undefined);
  return new Promise(resolve => {
    void locks.request(key, { ifAvailable: true }, lock => {
      if (!lock) { resolve(null); return undefined; }
      return new Promise<void>(done => resolve(() => done()));
    }).catch(() => resolve(() => undefined));
  });
}
