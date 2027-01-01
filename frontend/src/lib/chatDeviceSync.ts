/**
 * Keeps this device's copy of the saved chats up to date by itself. The first run brings every chat; later runs bring
 * only what changed since, and the mark moves on only when everything brought was read back and matched.
 */
import { copyChatsToDevice, type DeviceArchive, type ServerChat } from './chatDeviceCopy';

const MARK = 'xroga-chats-copied-to:';
type Row = ServerChat & { updated_at?: string };

export async function syncChatsToDevice(userId: string, page: (from: number, size: number, since?: string) => Promise<Row[]>, device: DeviceArchive,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const since = storage.getItem(MARK + userId) ?? undefined;
  let newest = since ?? '';
  const report = await copyChatsToDevice(async (from, size) => {
    const rows = await page(from, size, since);
    for (const row of rows) if (row.updated_at && row.updated_at > newest) newest = row.updated_at;
    return rows;
  }, device);
  if (report.complete && newest) storage.setItem(MARK + userId, newest);
  return report;
}
