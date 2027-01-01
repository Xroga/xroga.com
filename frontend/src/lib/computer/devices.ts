/** The person's other computers, reached over the internet through Xroga. Each connects out; nothing is opened on it. */
import type { ToolAnswer } from './agent';

export interface Device { id: string; name: string; system: string; online: boolean; lastSeen: string | null;
  /** A key a connected computer holds to finish tasks. It is not a computer steps can be sent to. */
  background?: boolean }
export type Api = <T>(path: string, init?: { method?: string; body?: string; signal?: AbortSignal }) => Promise<T>;
export interface DeviceDeps {
  api: Api;
  /** A tool on the computer this browser is connected to, when there is one. */
  local?: (tool: string, args: Record<string, unknown>, approved: boolean) => Promise<ToolAnswer>;
  pairingKey: () => string;
  site: string;
  server: string;
  /** What the connected computer says it is. */
  here: string;
  pause?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** PAUSED_DEVICE_UNAVAILABLE: a step is waiting for this computer to wake or reconnect. */
  onPaused?: (name: string) => void;
}

const BASE = '/api/computer/devices';
const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) return reject(signal.reason);
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});

let known: { at: number; devices: Device[] } | undefined;
export const forgetDevices = () => { known = undefined; };
/** Asked for at most every half minute; a signed-out or failing answer is simply no computers. */
export async function devices(api: Api, fresh = false): Promise<Device[]> {
  if (!fresh && known && Date.now() - known.at < 30_000) return known.devices;
  const found = await api<{ devices: Device[] }>(BASE).then(reply => (reply.devices ?? []).filter(device => !device.background)).catch(() => [] as Device[]);
  known = { at: Date.now(), devices: found };
  return found;
}

export const describeDevices = (list: Device[]) => list.length
  ? `Your computers reachable over the internet (put on:"name" on a tool to do it there): ${list.map(item => `${item.name} (${item.system}, ${item.online ? 'online' : 'offline'})`).join('; ')}`
  : '';

/** Whether a tool's "on" means one of these, not a second computer on the same network (user@address). */
export const overInternet = (args: Record<string, unknown>) => typeof args.on === 'string' && args.on.trim() !== '' && !args.on.includes('@');

const find = (list: Device[], name: string) => list.find(item => item.name.toLowerCase() === name.trim().toLowerCase());

export async function runOn(args: Record<string, unknown>, tool: string, approved: boolean, signal: AbortSignal, deps: DeviceDeps): Promise<ToolAnswer> {
  const { on, ...rest } = args;
  let device = find(await devices(deps.api), String(on));
  if (!device?.online) device = find(await devices(deps.api, true), String(on));
  if (!device) return { ok: false, error: `No computer is called "${on}". computers {action:"list"} shows them.` };
  const wanted = device;
  /** Waits, for as long as the person lets the task run, until the same computer answers again. */
  const back = async () => {
    deps.onPaused?.(wanted.name);
    for (;;) {
      await (deps.pause ?? sleep)(3_000, signal);
      signal.throwIfAborted();
      const now = (await devices(deps.api, true)).find(item => item.id === wanted.id);
      if (now?.online) return;
    }
  };
  /** Nothing has run when this is called, so sending after a wait cannot do anything twice. */
  const send = async () => {
    for (;;) {
      try {
        return (await deps.api<{ id: string }>(`${BASE}/${wanted.id}/jobs`, { method: 'POST', signal, body: JSON.stringify({ tool, args: rest }) })).id;
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof Error && / is not online/.test(error.message))) throw error;
        await back();
      }
    }
  };
  let id: string;
  try {
    id = await send();
  } catch (error) {
    signal.throwIfAborted();
    // Removed or too much waiting: said plainly, so the model can tell the person.
    forgetDevices();
    return { ok: false, error: error instanceof Error ? error.message : 'That computer could not be reached.' };
  }
  const cancel = () => { void deps.api(`${BASE}/jobs/${id}`, { method: 'DELETE' }).catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  let allowed = false;
  try {
    // Ten minutes is the longest one step may take to answer; long commands answer at once and are watched.
    for (let asked = 0; asked < 700; asked += 1) {
      await (deps.pause ?? sleep)(asked < 30 ? 500 : 1_000, signal);
      const reply = await deps.api<{ status: string; away?: boolean; result?: ToolAnswer & { notStarted?: boolean } }>(`${BASE}/jobs/${id}`, { signal }).catch(error => {
        signal.throwIfAborted();
        if (asked > 600) throw error;
        return { status: 'running' as const, away: false, result: undefined };
      });
      if (reply.away) {
        // Time asleep is not time taken to answer.
        deps.onPaused?.(wanted.name);
        asked -= 1;
        await (deps.pause ?? sleep)(3_000, signal);
        continue;
      }
      if (reply.result?.notStarted) {
        await back();
        id = await send();
        asked = -1;
        continue;
      }
      if (reply.result?.needsApproval && approved && !allowed) {
        // The person clicked Allow: the server approves the step it already holds, and that one is waited for.
        allowed = true;
        ({ id } = await deps.api<{ id: string }>(`${BASE}/jobs/${id}/approve`, { method: 'POST', signal }));
        asked = -1;
        continue;
      }
      if (reply.result) return reply.result;
    }
    return { ok: false, error: `${device.name} has not answered. It may still be working: look before doing it again.` };
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

/** computers {list | add | remove}: adding and removing change who can reach a computer, so the person is asked. */
export async function computersTool(args: Record<string, unknown>, approved: boolean, signal: AbortSignal, deps: DeviceDeps): Promise<ToolAnswer> {
  const action = String(args.action ?? 'list');
  const list = await devices(deps.api, true);
  if (action === 'list') return { ok: true, result: { computers: list.map(({ name, system, online, lastSeen }) => ({ name, system, online, lastSeen })) } };
  const name = String(args.name ?? '').trim();
  if (action === 'remove') {
    const device = find(list, name);
    if (!device) return { ok: false, error: `No computer is called "${name}".` };
    if (!approved) return { ok: false, needsApproval: true };
    await deps.api(`${BASE}/${device.id}`, { method: 'DELETE', signal });
    forgetDevices();
    return { ok: true, result: { removed: device.name } };
  }
  if (action !== 'add') return { ok: false, error: 'computers takes list, add or remove.' };
  if (!deps.local) return { ok: false, error: 'To add a computer, open Xroga on that computer, connect it, and ask there.' };
  if (!name) return { ok: false, error: 'Give the computer a name, such as "Home PC".' };
  if (!approved) return { ok: false, needsApproval: true };
  const system = /"system":"Windows"/.test(deps.here) ? 'Windows' : /Darwin|macOS|"system":"Mac/i.test(deps.here) ? 'Mac' : 'Linux';
  const added = await deps.api<{ id: string; name: string; token: string }>(BASE, { method: 'POST', signal, body: JSON.stringify({ name, system }) });
  const windows = system === 'Windows';
  const script = windows ? 'cloud.ps1' : 'cloud.py';
  const folder = windows ? '$env:LOCALAPPDATA\\Xroga\\cloud' : '$HOME/.xroga/cloud';
  const settings = JSON.stringify({ token: added.token, key: deps.pairingKey(), server: deps.server, site: deps.site, name: added.name });
  // On Mac and Linux the folder is closed to other users before anything secret goes into it; Windows keeps a user's
  // local app data private already.
  const closed = windows ? { ok: true } : await deps.local('run', { command: `mkdir -p "${folder}" && chmod 700 "${folder}"`, waitMs: 15_000 }, true);
  // The key goes in a file through the write tool, so it never appears in a command or in the list of commands.
  const written = !closed.ok ? closed : await deps.local('write', { path: windows ? '%LOCALAPPDATA%\\Xroga\\cloud\\device.json' : '~/.xroga/cloud/device.json', text: settings }, true);
  const command = windows
    ? `$f = "${folder}"; Invoke-WebRequest -UseBasicParsing ${deps.site}/connect/${script} -OutFile "$f\\${script}"; powershell -NoProfile -ExecutionPolicy Bypass -File "$f\\${script}" -Install`
    : `curl -fsSL ${deps.site}/connect/${script} -o "${folder}/${script}" && python3 "${folder}/${script}" --install`;
  const started = written.ok ? await deps.local('run', { command, waitMs: 25_000 }, true) : written;
  forgetDevices();
  if (!started.ok || !/STARTED/.test(JSON.stringify(started.result ?? ''))) {
    await deps.api(`${BASE}/${added.id}`, { method: 'DELETE' }).catch(() => undefined);
    // Nothing that holds a key is left behind.
    await deps.local('run', { command: windows ? `Remove-Item -LiteralPath "${folder}\\device.json" -Force -ErrorAction SilentlyContinue` : `rm -f "${folder}/device.json"`, waitMs: 15_000 }, true).catch(() => undefined);
    return { ok: false, error: `It could not be set up: ${started.error ?? JSON.stringify(started.result ?? '').slice(0, 600)}` };
  }
  return { ok: true, result: { added: added.name, note: 'From Xroga on any other device, signed in to this account, ask for this computer by that name. It must be on, awake and signed in. A small window named "Xroga internet access" shows what is done; closing it stops it until the next sign-in, and computers remove ends it.' } };
}
