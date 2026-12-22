import { createHash } from 'node:crypto';
import type { Database } from './database.js';
import { sendExpoPushBatch, validateExpoPushToken, type BookingPushResult, type ExpoMessage } from './passenger-web-push.js';

export type PushPlatform = 'ios' | 'android' | 'unknown';
export type PushBroadcastRecord = {
  id: number;
  title: string;
  body: string;
  sentCount: number;
  failedCount: number;
  removedCount: number;
  createdAt: string;
  createdByName: string | null;
};
export type PushBroadcastSummary = {
  deviceCount: number;
  recent: PushBroadcastRecord[];
};
export type PushBroadcastDeliver = (tokens: readonly string[], message: ExpoMessage) => Promise<BookingPushResult[]>;

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
const normalizePlatform = (value: unknown): PushPlatform => value === 'ios' || value === 'android' ? value : 'unknown';
const normalizeLocale = (value: unknown): string => value === 'en' || value === 'ru' ? value : 'ka';
const batchLimit = 100;

export async function upsertPushDevice(
  db: Database,
  rawToken: unknown,
  options: { previousToken?: unknown; platform?: unknown; locale?: unknown; now: Date },
): Promise<boolean> {
  const token = validateExpoPushToken(rawToken);
  if (!token) return false;
  const previous = options.previousToken ? validateExpoPushToken(options.previousToken) : null;
  if (previous && previous !== token) {
    await db.prepare('DELETE FROM passenger_push_devices WHERE token_hash=?').run(tokenHash(previous));
  }
  const hash = tokenHash(token);
  const platform = normalizePlatform(options.platform);
  const locale = normalizeLocale(options.locale);
  const stamp = options.now.toISOString();
  const existing = await db.prepare('SELECT token_hash, platform FROM passenger_push_devices WHERE token_hash=?').get(hash);
  if (existing) {
    const nextPlatform = platform === 'unknown' ? String(existing.platform ?? 'unknown') : platform;
    await db.prepare('UPDATE passenger_push_devices SET token=?, platform=?, locale=?, updated_at=? WHERE token_hash=?')
      .run(token, nextPlatform, locale, stamp, hash);
  } else {
    await db.prepare('INSERT INTO passenger_push_devices(token_hash, token, platform, locale, updated_at) VALUES (?,?,?,?,?)')
      .run(hash, token, platform, locale, stamp);
  }
  return true;
}

export async function removePushDevice(db: Database, rawToken: unknown): Promise<boolean> {
  const token = validateExpoPushToken(rawToken);
  if (!token) return false;
  await db.prepare('DELETE FROM passenger_push_devices WHERE token_hash=?').run(tokenHash(token));
  return true;
}

export async function readPushBroadcastSummary(db: Database): Promise<PushBroadcastSummary> {
  const countRow = await db.prepare('SELECT COUNT(*) AS n FROM passenger_push_devices').get();
  const rows = await db.prepare(`SELECT b.id, b.title, b.body, b.sent_count, b.failed_count, b.removed_count, b.created_at, u.name AS created_by_name
    FROM push_broadcasts b LEFT JOIN users u ON u.id=b.created_by
    ORDER BY b.id DESC LIMIT 10`).all();
  return {
    deviceCount: Number(countRow?.n ?? 0),
    recent: rows.map(row => ({
      id: Number(row.id),
      title: String(row.title),
      body: String(row.body),
      sentCount: Number(row.sent_count ?? 0),
      failedCount: Number(row.failed_count ?? 0),
      removedCount: Number(row.removed_count ?? 0),
      createdAt: String(row.created_at),
      createdByName: row.created_by_name ? String(row.created_by_name) : null,
    })),
  };
}

export async function sendPushBroadcast(
  db: Database,
  input: { title: string; body: string; employeeId: number; now: Date },
  deliverBatch: PushBroadcastDeliver = sendExpoPushBatch,
): Promise<PushBroadcastRecord & { totalDevices: number }> {
  const devices = await db.prepare('SELECT token_hash, token FROM passenger_push_devices ORDER BY updated_at DESC').all();
  let sentCount = 0;
  let failedCount = 0;
  let removedCount = 0;
  const staleHashes: string[] = [];
  const message: ExpoMessage = {
    title: input.title,
    body: input.body,
    data: { type: 'broadcast' },
  };
  for (let start = 0; start < devices.length; start += batchLimit) {
    const chunk = devices.slice(start, start + batchLimit);
    const outcomes = await deliverBatch(chunk.map(row => String(row.token)), message).catch(() => chunk.map(() => 'retry' as const));
    for (let i = 0; i < chunk.length; i++) {
      const outcome = outcomes[i];
      if (outcome === 'sent') sentCount++;
      else if (outcome === 'gone' || outcome === 'invalid') {
        removedCount++;
        staleHashes.push(String(chunk[i].token_hash));
      } else {
        failedCount++;
      }
    }
  }
  for (const hash of staleHashes) {
    await db.prepare('DELETE FROM passenger_push_devices WHERE token_hash=?').run(hash);
  }
  const createdAt = input.now.toISOString();
  const inserted = await db.prepare(
    'INSERT INTO push_broadcasts(title, body, sent_count, failed_count, removed_count, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
  ).run(input.title, input.body, sentCount, failedCount, removedCount, input.employeeId, createdAt);
  const author = await db.prepare('SELECT name FROM users WHERE id=?').get(input.employeeId);
  return {
    id: Number(inserted.lastInsertRowid),
    title: input.title,
    body: input.body,
    sentCount,
    failedCount,
    removedCount,
    totalDevices: devices.length,
    createdAt,
    createdByName: author?.name ? String(author.name) : null,
  };
}
