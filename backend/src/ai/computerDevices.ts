/**
 * A person's computers, reached over the internet. Each computer connects out to Xroga and asks for work; nothing is
 * opened on it. A step is handed to the computer once and never sent again, because it may already have happened.
 */
import { createHash, randomBytes } from 'node:crypto';

export interface Device { id: string; userId: string; name: string; system: 'Windows' | 'Mac' | 'Linux'; lastSeen: number; revoked: boolean }
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
export interface Job { id: string; userId: string; deviceId: string; tool: string; args: Record<string, unknown> | null; approved: boolean; status: JobStatus; result: unknown; created: number }

export interface DeviceStore {
  devices(userId: string): Promise<Device[]>;
  deviceByToken(tokenHash: string): Promise<Device | null>;
  addDevice(userId: string, name: string, system: Device['system'], tokenHash: string): Promise<string>;
  revoke(userId: string, deviceId: string): Promise<void>;
  seen(deviceId: string, at: number): Promise<void>;
  addJob(job: Pick<Job, 'userId' | 'deviceId' | 'tool' | 'args' | 'approved'>): Promise<string>;
  job(userId: string, jobId: string): Promise<Job | null>;
  waiting(deviceId: string): Promise<Job[]>;
  /** Moves a job from one state to another; false when it was no longer in the first. */
  move(jobId: string, from: JobStatus, to: JobStatus, patch?: { result?: unknown; args?: null }): Promise<boolean>;
  /** Forgets what finished steps of one computer asked for, where they were made before a time. */
  forget(deviceId: string, before: number): Promise<void>;
}

export class DeviceRefused extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const ONLINE_MS = 45_000;
/** A step nobody has picked up is given up, so a computer that wakes much later does not do old work. */
export const QUEUE_MS = 3 * 60_000;
/** How long a step that is waiting for the person's Allow can still be allowed. */
export const APPROVAL_MS = 10 * 60_000;
const asksFirst = (result: unknown) => (result as { needsApproval?: unknown } | null)?.needsApproval === true;
const MAX_DEVICES = 20;
const MAX_WAITING = 20;
export const TOKEN_SHAPE = /^xrc_[A-Za-z0-9_-]{43}$/;
/** A key for one paired computer to ask for the next step of a task while no page is open. It can do nothing else: the key of a
 *  computer reached over the internet cannot spend model credit, and this one cannot take that computer's steps. */
export const TASK_TOKEN_SHAPE = /^xrt_[A-Za-z0-9_-]{43}$/;
const BACKGROUND = 'Background tasks: ';
const tasksOnly = (device: Device) => device.name.startsWith(BACKGROUND);
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
const gone = () => new DeviceRefused('That computer is not on your list any more.', 404);

export async function listDevices(store: DeviceStore, userId: string, now = Date.now()) {
  return (await store.devices(userId)).filter(device => !device.revoked)
    .map(({ id, name, system, lastSeen, ...device }) => ({ id, name, system, online: !tasksOnly({ ...device, id, name, system, lastSeen }) && now - lastSeen < ONLINE_MS,
      lastSeen: lastSeen ? new Date(lastSeen).toISOString() : null, ...(name.startsWith(BACKGROUND) ? { background: true } : {}) }));
}

/** The key is shown this once, to be written on the computer itself. */
export async function addDevice(store: DeviceStore, userId: string, name: string, system: Device['system'], prefix: 'xrc_' | 'xrt_' = 'xrc_') {
  const mine = (await store.devices(userId)).filter(device => !device.revoked);
  const clean = name.replace(/[\u0000-\u001f\u007f@]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!clean) throw new DeviceRefused('Give the computer a name.');
  // Connecting the same computer again replaces its old key.
  for (const old of mine.filter(device => device.name.toLowerCase() === clean.toLowerCase())) await store.revoke(userId, old.id);
  // A key for finishing tasks is not one more computer: it is outside the limit, and never makes a computer be refused.
  if (prefix === 'xrc_' && mine.filter(device => !tasksOnly(device) && device.name.toLowerCase() !== clean.toLowerCase()).length >= MAX_DEVICES) throw new DeviceRefused(`Up to ${MAX_DEVICES} computers. Remove one first.`);
  const token = `${prefix}${randomBytes(32).toString('base64url')}`;
  return { id: await store.addDevice(userId, clean, system, tokenHash(token)), name: clean, token };
}

export async function addTaskKey(store: DeviceStore, userId: string, name: string, system: Device['system'], now = Date.now()) {
  const key = await addDevice(store, userId, `${BACKGROUND}${name}`, system, 'xrt_');
  await store.seen(key.id, now);
  return key;
}

/** Whose task this key may go on with. It stays good until the person removes it, however long the computer was off. */
export async function taskOwner(store: DeviceStore, token: string, now = Date.now()) {
  const device = TASK_TOKEN_SHAPE.test(token) ? await store.deviceByToken(tokenHash(token)) : null;
  if (!device || device.revoked) throw new DeviceRefused('This computer was removed from Xroga.', 401);
  await store.seen(device.id, now);
  return { userId: device.userId, deviceId: device.id };
}

async function owned(store: DeviceStore, userId: string, deviceId: string) {
  const device = (await store.devices(userId)).find(item => item.id === deviceId && !item.revoked);
  if (!device) throw gone();
  return device;
}

export async function removeDevice(store: DeviceStore, userId: string, deviceId: string) {
  await owned(store, userId, deviceId);
  for (const job of await store.waiting(deviceId)) await store.move(job.id, job.status, 'cancelled', { args: null });
  await store.revoke(userId, deviceId);
}

export async function sendJob(store: DeviceStore, userId: string, deviceId: string, step: { tool: string; args: Record<string, unknown> }, now = Date.now()) {
  const device = await owned(store, userId, deviceId);
  if (tasksOnly(device) || now - device.lastSeen >= ONLINE_MS) throw new DeviceRefused(`${device.name} is not online. It must be on, awake and connected to the internet.`, 409);
  if ((await store.waiting(deviceId)).length >= MAX_WAITING) throw new DeviceRefused(`${device.name} already has ${MAX_WAITING} steps waiting.`, 429);
  await store.forget(deviceId, now - APPROVAL_MS);
  // Never approved here, whatever the request says: only approveJob can approve, and only a step already stored.
  return store.addJob({ userId, deviceId, tool: step.tool, args: step.args, approved: false });
}

/** The person allowed a step their computer would not do unasked. Exactly the stored step is sent again, once; the request carries nothing to change. */
export async function approveJob(store: DeviceStore, userId: string, jobId: string, now = Date.now()) {
  const job = await store.job(userId, jobId);
  if (!job) throw new DeviceRefused('No such step.', 404);
  const device = await owned(store, userId, job.deviceId);
  if (job.status !== 'done' || !job.args || now - job.created > APPROVAL_MS) throw new DeviceRefused('That step is not waiting to be allowed. Nothing was done.', 409);
  if (now - device.lastSeen >= ONLINE_MS) throw new DeviceRefused(`${device.name} is not online. It must be on, awake and connected to the internet.`, 409);
  // Taken first, so two requests cannot both use the same step.
  if (!await store.move(job.id, 'done', 'cancelled', { args: null })) throw new DeviceRefused('That step was already allowed.', 409);
  return store.addJob({ userId, deviceId: job.deviceId, tool: job.tool, args: job.args, approved: true });
}

/** What became of a step. A finished one is handed over once and its contents are then forgotten. */
export async function readJob(store: DeviceStore, userId: string, jobId: string, now = Date.now()) {
  const job = await store.job(userId, jobId);
  if (!job) throw new DeviceRefused('No such step.', 404);
  if (job.status === 'queued' && now - job.created > QUEUE_MS && await store.move(job.id, 'queued', 'failed', { args: null })) {
    return { status: 'failed' as const, result: { ok: false, notStarted: true, error: 'The computer did not pick this up in time. Nothing was done.' } };
  }
  if (job.status === 'queued' || job.status === 'running') {
    // Asleep, switched off or cut off: the step waits for that same computer and is not failed or moved elsewhere.
    const device = (await store.devices(userId)).find(item => item.id === job.deviceId);
    return device && now - device.lastSeen >= ONLINE_MS ? { status: job.status, away: true as const } : { status: job.status };
  }
  const result = job.result ?? { ok: false, error: job.status === 'cancelled' ? 'This step was cancelled.' : 'The computer stopped before answering. It may or may not have happened: look before doing it again.' };
  if (job.result !== null) await store.move(job.id, job.status, job.status, { result: null, ...(asksFirst(job.result) ? {} : { args: null }) });
  return { status: job.status, result };
}

export async function cancelJob(store: DeviceStore, userId: string, jobId: string) {
  const job = await store.job(userId, jobId);
  if (!job) return;
  // A step already on the computer is not recalled from here; the program it started is ended with the kill tool.
  await store.move(job.id, 'queued', 'cancelled', { args: null });
}

async function authenticate(store: DeviceStore, token: string) {
  const device = TOKEN_SHAPE.test(token) ? await store.deviceByToken(tokenHash(token)) : null;
  if (!device || device.revoked) throw new DeviceRefused('This computer was removed from Xroga.', 401);
  return device;
}

/** The computer asks for work. It does one step at a time, so anything still marked running was cut off. */
export async function poll(store: DeviceStore, token: string, now = Date.now()) {
  const device = await authenticate(store, token);
  await store.seen(device.id, now);
  const open = await store.waiting(device.id);
  for (const cut of open.filter(job => job.status === 'running')) await store.move(cut.id, 'running', 'failed', { args: null });
  for (const job of open.filter(item => item.status === 'queued')) {
    if (now - job.created > QUEUE_MS) { await store.move(job.id, 'queued', 'failed', { args: null }); continue; }
    if (await store.move(job.id, 'queued', 'running')) return { job: { id: job.id, tool: job.tool, args: job.args ?? {}, approved: job.approved } };
  }
  return {};
}

export async function finishJob(store: DeviceStore, token: string, jobId: string, result: unknown, now = Date.now()) {
  const device = await authenticate(store, token);
  await store.seen(device.id, now);
  const mine = (await store.waiting(device.id)).find(job => job.id === jobId);
  // What an unapproved step asked is kept for a short while, so the person's Allow can name it.
  if (mine) await store.move(jobId, 'running', 'done', { result, ...(asksFirst(result) && !mine.approved ? {} : { args: null }) });
}
