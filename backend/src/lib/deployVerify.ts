import { boundedPublicGet, publicHttpsUrl } from '../security/egress/urlPolicy.js';
const NETLIFY_NOT_FOUND = /site not found/i;
const GENERIC_NOT_FOUND = /<title>\s*404/i;

/** Waits between checks. Tests replace it so they never wait in real time. */
export const deployVerifyTiming = {
  sleep: (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms)),
  firstWaitMs: 250,
  maxWaitBetweenMs: 3_000,
  get: (url: string) => boundedPublicGet(url,{maxBytes:1024*1024,timeoutMs:12_000,maxRedirects:3,allowHttpErrors:true}),
};

/**
 * Returns true when the URL serves real HTML (not Netlify/Vercel placeholder 404 pages).
 *
 * A fresh deploy usually goes live within a second or two, so checks start 250 ms apart and double up to 3 s,
 * instead of a fixed 3 s pause that made a site live after 0.5 s wait 3 s to be reported. Every failed
 * check waits, including a 200 that is not yet HTML, so a CDN placeholder never causes a burst of requests.
 * The last wait never runs past the deadline.
 */
export async function verifyLivePreviewUrl(url: string, maxWaitMs = 90_000, now: () => number = Date.now): Promise<boolean> {
  try { publicHttpsUrl(url); } catch { return false; }
  if(!Number.isFinite(maxWaitMs)||maxWaitMs<1||maxWaitMs>90_000)return false;

  const deadline = now() + maxWaitMs;
  let wait = deployVerifyTiming.firstWaitMs;

  while (now() < deadline) {
    try {
      const res = await deployVerifyTiming.get(url);
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const text = res.bytes.toString('utf8').slice(0, 12_000);
        const placeholder = NETLIFY_NOT_FOUND.test(text) || (GENERIC_NOT_FOUND.test(text) && text.length < 8000);
        if (!placeholder && (text.includes('<!DOCTYPE') || text.includes('<html'))) return true;
      }
    } catch {
      // Not reachable yet; checked again after the wait below.
    }
    const remaining = deadline - now();
    if (remaining <= 0) break;
    await deployVerifyTiming.sleep(Math.min(wait, remaining));
    wait = Math.min(wait * 2, deployVerifyTiming.maxWaitBetweenMs);
  }

  return false;
}
