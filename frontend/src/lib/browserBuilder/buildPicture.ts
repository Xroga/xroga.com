/** A picture of what this chat built last, as it looks on a computer screen. */
import { lastBuildId, builds } from './runner';

export async function pictureOfChatBuild(messages: ReadonlyArray<{ role: string; content: string }>): Promise<File | undefined> {
  const id = lastBuildId(messages), files = id ? builds.view(id).session?.files : undefined;
  if (!files || !Object.keys(files).length) return;
  const { pictureOfBuild } = await import('./browserCheck'), stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20_000);
  try {
    const shot = await pictureOfBuild(files, stop.signal);
    return shot ? new File([Uint8Array.from(atob(shot.split(',')[1]!), (one) => one.charCodeAt(0))], 'the page built in this chat.jpg', { type: 'image/jpeg' }) : undefined;
  } finally { clearTimeout(timer); }
}
