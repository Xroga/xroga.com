import type { SupabaseClient } from '@supabase/supabase-js';
import type { Device, DeviceStore, Job } from './computerDevices.js';

const DEVICE = 'id,user_id,name,system,last_seen_at,revoked_at';
const JOB = 'id,user_id,device_id,tool,args,approved,status,result,created_at';
type Row = Record<string, any>;
const device = (row: Row): Device => ({ id: row.id, userId: row.user_id, name: row.name, system: row.system, lastSeen: row.last_seen_at ? Date.parse(row.last_seen_at) : 0, revoked: Boolean(row.revoked_at) });
const job = (row: Row): Job => ({ id: row.id, userId: row.user_id, deviceId: row.device_id, tool: row.tool, args: row.args, approved: row.approved, status: row.status, result: row.result, created: Date.parse(row.created_at) });
const must = <T extends { error: unknown }>(answer: T): T => { if (answer.error) throw new Error('computer device storage failed'); return answer; };

/** Every query for a person names that person: the server key is not limited by row security. */
export function supabaseDeviceStore(db: SupabaseClient): DeviceStore {
  const devices = () => db.from('xroga_computer_devices');
  const jobs = () => db.from('xroga_computer_jobs');
  return {
    devices: async userId => (must(await devices().select(DEVICE).eq('user_id', userId).is('revoked_at', null).order('created_at')).data ?? []).map(device),
    deviceByToken: async hash => { const { data } = must(await devices().select(DEVICE).eq('token_hash', hash).maybeSingle()); return data ? device(data) : null; },
    addDevice: async (userId, name, system, hash) => must(await devices().insert({ user_id: userId, name, system, token_hash: hash }).select('id').single()).data!.id,
    revoke: async (userId, id) => { must(await devices().update({ revoked_at: new Date().toISOString() }).eq('user_id', userId).eq('id', id)); },
    seen: async (id, at) => { must(await devices().update({ last_seen_at: new Date(at).toISOString() }).eq('id', id)); },
    addJob: async item => must(await jobs().insert({ user_id: item.userId, device_id: item.deviceId, tool: item.tool, args: item.args, approved: item.approved }).select('id').single()).data!.id,
    job: async (userId, id) => { const { data } = must(await jobs().select(JOB).eq('user_id', userId).eq('id', id).maybeSingle()); return data ? job(data) : null; },
    waiting: async deviceId => (must(await jobs().select(JOB).eq('device_id', deviceId).in('status', ['queued', 'running']).order('created_at').limit(40)).data ?? []).map(job),
    forget: async (deviceId, before) => { must(await jobs().update({ args: null }).eq('device_id', deviceId).eq('status', 'done').lt('created_at', new Date(before).toISOString())); },
    move: async (id, from, to, patch) => {
      const at = new Date().toISOString();
      const change = { status: to, ...patch, ...(to === 'running' ? { claimed_at: at } : from !== to ? { finished_at: at } : {}) };
      return Boolean(must(await jobs().update(change).eq('id', id).eq('status', from).select('id')).data?.length);
    },
  };
}
