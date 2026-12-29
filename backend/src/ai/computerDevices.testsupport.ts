import { randomUUID } from 'node:crypto';
import type { Device, DeviceStore, Job } from './computerDevices.js';

/** The same rules as the database store, held in memory. */
export function memoryDeviceStore(now: () => number = Date.now): DeviceStore & { jobs: Job[] } {
  const devices: Array<Device & { hash: string }> = [];
  const jobs: Job[] = [];
  return {
    jobs,
    devices: async userId => devices.filter(item => item.userId === userId && !item.revoked).map(item => ({ ...item })),
    deviceByToken: async hash => { const found = devices.find(item => item.hash === hash); return found ? { ...found } : null; },
    addDevice: async (userId, name, system, hash) => { const id = randomUUID(); devices.push({ id, userId, name, system, hash, lastSeen: 0, revoked: false }); return id; },
    revoke: async (userId, id) => { for (const item of devices) if (item.userId === userId && item.id === id) item.revoked = true; },
    seen: async (id, at) => { for (const item of devices) if (item.id === id) item.lastSeen = at; },
    addJob: async item => { const id = randomUUID(); jobs.push({ ...item, id, status: 'queued', result: null, created: now() }); return id; },
    job: async (userId, id) => { const found = jobs.find(item => item.userId === userId && item.id === id); return found ? { ...found } : null; },
    waiting: async deviceId => jobs.filter(item => item.deviceId === deviceId && (item.status === 'queued' || item.status === 'running')).map(item => ({ ...item })),
    forget: async (deviceId, before) => { for (const item of jobs) if (item.deviceId === deviceId && item.status === 'done' && item.created < before) item.args = null; },
    move: async (id, from, to, patch) => {
      const found = jobs.find(item => item.id === id && item.status === from);
      if (!found) return false;
      Object.assign(found, { status: to }, patch);
      return true;
    },
  };
}
