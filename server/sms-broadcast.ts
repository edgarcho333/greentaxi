import type { Database } from './database.js';
import { listPassengers } from './passengers.js';

function tbilisiDate(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (type: string) => parts.find(part => part.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
function addDays(date: string, count: number): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + count);
  return parsed.toISOString().slice(0, 10);
}

export type SmsAudience = 'all' | 'ordered' | 'recent30';
export type SmsCampaignStatus = 'pending' | 'sending' | 'paused' | 'completed' | 'failed';
export type SmsSendResult =
  | { ok: true; messageId: string; qnt: number }
  | { ok: false; error: string; insufficientBalance?: boolean };
export type SmsDeliver = (apiKey: string, input: { phone: string; content: string; smsno: 1 | 2 }) => Promise<SmsSendResult>;
export type SmsBalance = { balance: number; overdraft: number; overdue: number };
export type SmsBalanceFetcher = (apiKey: string) => Promise<SmsBalance | null>;

export type SmsAudienceCounts = {
  totalRecords: number;
  all: number;
  ordered: number;
  recent30: number;
  excluded: {
    testOrFake: number;
    foreign: number;
    landline: number;
    invalid: number;
  };
};

export type SmsBroadcastRecord = {
  id: number;
  content: string;
  smsno: 1 | 2;
  audience: SmsAudience;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  pendingCount: number;
  smsUnits: number;
  status: SmsCampaignStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  createdByName: string | null;
};

export type SmsBroadcastSummary = {
  configured: boolean;
  maskedKey: string | null;
  balance: SmsBalance | null;
  counts: SmsAudienceCounts;
  recent: SmsBroadcastRecord[];
};

const API_KEY_SETTING = 'sender_ge_api_key';
const TEST_WORD_RE = /ტესტ|test|demo|დემო/i;
const REPEATED_TAIL_RE = /^(\d)\1{5}$/;
const FAKE_TAILS = new Set(['123456', '654321', '112233']);
const FAKE_PHONES = new Set(['599000111']);

export function normalizeGeorgianMobile9(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (/^9955\d{8}$/.test(digits)) return digits.slice(3);
  if (/^5\d{8}$/.test(digits)) return digits;
  return null;
}

export function estimateSmsSegments(content: string): { length: number; unicode: boolean; segments: number } {
  const length = content.length;
  // Standard GSM-7 basic ASCII check; any Georgian/Unicode char uses UCS-2 (70 / 67).
  const unicode = /[^\x20-\x7E\r\n]/.test(content);
  if (length === 0) return { length: 0, unicode, segments: 0 };
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const segments = length <= single ? 1 : Math.ceil(length / multi);
  return { length, unicode, segments };
}

export async function readSmsApiKey(db: Database): Promise<string> {
  const row = await db.prepare('SELECT value FROM settings WHERE key=?').get(API_KEY_SETTING);
  const fromDb = typeof row?.value === 'string' ? row.value.trim() : '';
  if (fromDb) return fromDb;
  return (process.env.SENDER_GE_API_KEY ?? '').trim();
}

export async function saveSmsApiKey(db: Database, rawKey: string): Promise<void> {
  const clean = rawKey.trim();
  const existing = await db.prepare('SELECT key FROM settings WHERE key=?').get(API_KEY_SETTING);
  if (existing) {
    await db.prepare('UPDATE settings SET value=? WHERE key=?').run(clean, API_KEY_SETTING);
  } else {
    await db.prepare('INSERT INTO settings(key, value) VALUES (?,?)').run(API_KEY_SETTING, clean);
  }
}

export function maskApiKey(key: string): string | null {
  if (!key) return null;
  if (key.length <= 6) return '••••';
  return `••••••••${key.slice(-4)}`;
}

export async function fetchSenderGeBalance(apiKey: string): Promise<SmsBalance | null> {
  if (!apiKey) return null;
  try {
    const response = await fetch(`https://sender.ge/api/getBalance.php?apikey=${encodeURIComponent(apiKey)}`, {
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) return null;
    const json = await response.json() as { data?: Array<{ balance?: string | number; overdraft?: string | number; overdue?: string | number }> };
    const first = json?.data?.[0];
    if (!first) return null;
    const balance = Number(first.balance ?? 0);
    const overdraft = Number(first.overdraft ?? 0);
    const overdue = Number(first.overdue ?? 0);
    if (!Number.isFinite(balance)) return null;
    return {
      balance,
      overdraft: Number.isFinite(overdraft) ? overdraft : 0,
      overdue: Number.isFinite(overdue) ? overdue : 0,
    };
  } catch {
    return null;
  }
}

export async function sendSenderGeSms(
  apiKey: string,
  input: { phone: string; content: string; smsno: 1 | 2 },
): Promise<SmsSendResult> {
  try {
    const body = new URLSearchParams({
      apikey: apiKey,
      smsno: String(input.smsno),
      destination: input.phone,
      content: input.content,
    });
    const response = await fetch('https://sender.ge/api/send.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const raw = await response.text();
    let json: any = null;
    try { json = JSON.parse(raw); } catch { /* Non-JSON error text. */ }
    const first = Array.isArray(json?.data) ? json.data[0] : null;
    if (response.ok && first && first.messageId) {
      const qnt = Math.max(1, Number(first.qnt ?? estimateSmsSegments(input.content).segments) || 1);
      return { ok: true, messageId: String(first.messageId), qnt };
    }
    const errMsg = String(json?.message || json?.error || raw || `HTTP ${response.status}`).slice(0, 200);
    const lowBal = /balance|money|fund|credit|ბალანს/i.test(errMsg);
    return { ok: false, error: errMsg, insufficientBalance: lowBal };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 200) : 'ქსელის შეცდომა' };
  }
}

export async function extractSmsRecipients(db: Database, now: Date): Promise<{
  counts: SmsAudienceCounts;
  lists: Record<SmsAudience, string[]>;
}> {
  const passengers = await listPassengers(db, now);
  const cutoff30 = addDays(tbilisiDate(now), -30);
  const seen = new Set<string>();
  const all: string[] = [];
  const ordered: string[] = [];
  const recent30: string[] = [];
  let testOrFake = 0;
  let foreign = 0;
  let landline = 0;
  let invalid = 0;

  for (const passenger of passengers) {
    const raw = String(passenger.phone ?? '');
    const digits = raw.replace(/\D/g, '');
    const norm9 = normalizeGeorgianMobile9(raw);
    if (!norm9) {
      if (/^(995)?(32|370|3[0-9]|4[0-9])\d{6,7}$/.test(digits)) landline++;
      else if (digits.length >= 10) foreign++;
      else invalid++;
      continue;
    }
    if (seen.has(norm9)) continue;
    seen.add(norm9);

    const tail = norm9.slice(3);
    const label = `${passenger.name ?? ''} ${passenger.address ?? ''}`;
    if (TEST_WORD_RE.test(label) || REPEATED_TAIL_RE.test(tail) || FAKE_TAILS.has(tail) || FAKE_PHONES.has(norm9)) {
      testOrFake++;
      continue;
    }

    all.push(norm9);
    if (Number(passenger.orderCount ?? 0) >= 1) ordered.push(norm9);
    if (String(passenger.latestDate ?? '') >= cutoff30) recent30.push(norm9);
  }

  return {
    counts: {
      totalRecords: passengers.length,
      all: all.length,
      ordered: ordered.length,
      recent30: recent30.length,
      excluded: { testOrFake, foreign, landline, invalid },
    },
    lists: { all, ordered, recent30 },
  };
}

function mapCampaign(row: Record<string, any>): SmsBroadcastRecord {
  const total = Number(row.total_recipients ?? 0);
  const sent = Number(row.sent_count ?? 0);
  const failed = Number(row.failed_count ?? 0);
  return {
    id: Number(row.id),
    content: String(row.content ?? ''),
    smsno: Number(row.smsno) === 1 ? 1 : 2,
    audience: (row.audience === 'ordered' || row.audience === 'recent30' ? row.audience : 'all') as SmsAudience,
    totalRecipients: total,
    sentCount: sent,
    failedCount: failed,
    pendingCount: Math.max(0, total - sent - failed),
    smsUnits: Number(row.sms_units ?? 0),
    status: String(row.status ?? 'pending') as SmsCampaignStatus,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : null,
  };
}

export async function readSmsCampaign(db: Database, id: number): Promise<SmsBroadcastRecord | null> {
  const row = await db.prepare(`SELECT c.*, u.name AS created_by_name
    FROM sms_broadcasts c LEFT JOIN users u ON u.id = c.created_by
    WHERE c.id = ?`).get(id);
  return row ? mapCampaign(row) : null;
}

export async function readSmsBroadcastSummary(
  db: Database,
  now: Date,
  balanceFetcher: SmsBalanceFetcher = fetchSenderGeBalance,
): Promise<SmsBroadcastSummary> {
  const [apiKey, extracted, rows] = await Promise.all([
    readSmsApiKey(db),
    extractSmsRecipients(db, now),
    db.prepare(`SELECT c.*, u.name AS created_by_name
      FROM sms_broadcasts c LEFT JOIN users u ON u.id = c.created_by
      ORDER BY c.id DESC LIMIT 10`).all(),
  ]);
  const balance = apiKey ? await balanceFetcher(apiKey) : null;
  return {
    configured: Boolean(apiKey),
    maskedKey: maskApiKey(apiKey),
    balance,
    counts: extracted.counts,
    recent: rows.map(mapCampaign),
  };
}

export async function createSmsCampaign(
  db: Database,
  input: { content: string; smsno: 1 | 2; audience: SmsAudience; employeeId: number; now: Date },
): Promise<SmsBroadcastRecord> {
  const extracted = await extractSmsRecipients(db, input.now);
  const phones = extracted.lists[input.audience];
  if (phones.length === 0) throw new Error('NO_RECIPIENTS');
  const stamp = input.now.toISOString();
  const campaignId = await db.transaction(async () => {
    const inserted = await db.prepare(
      `INSERT INTO sms_broadcasts(content, smsno, audience, total_recipients, sent_count, failed_count, sms_units, status, created_by, created_at, updated_at)
       VALUES (?,?,?,?,0,0,0,'pending',?,?,?)`,
    ).run(input.content, input.smsno, input.audience, phones.length, input.employeeId, stamp, stamp);
    const id = Number(inserted.lastInsertRowid);
    const chunkSize = 200;
    for (let i = 0; i < phones.length; i += chunkSize) {
      const slice = phones.slice(i, i + chunkSize);
      const placeholders = slice.map(() => '(?,?,?)').join(',');
      const params: Array<string | number> = [];
      for (const phone of slice) params.push(id, phone, 'pending');
      await db.prepare(`INSERT INTO sms_broadcast_recipients(campaign_id, phone, status) VALUES ${placeholders}`).run(...params);
    }
    return id;
  });
  return (await readSmsCampaign(db, campaignId))!;
}

async function runPool<T, R>(items: readonly T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  }));
  return results;
}

export async function stepSmsCampaign(
  db: Database,
  campaignId: number,
  options: { batchSize?: number; concurrency?: number; now: Date },
  deliverSms: SmsDeliver = sendSenderGeSms,
): Promise<{
  campaign: SmsBroadcastRecord;
  processedInBatch: number;
  sentInBatch: number;
  failedInBatch: number;
  stoppedReason: 'completed' | 'insufficient_balance' | null;
}> {
  const current = await readSmsCampaign(db, campaignId);
  if (!current) throw new Error('NOT_FOUND');
  if (current.status === 'completed') {
    return { campaign: current, processedInBatch: 0, sentInBatch: 0, failedInBatch: 0, stoppedReason: 'completed' };
  }
  const apiKey = await readSmsApiKey(db);
  if (!apiKey) throw new Error('NOT_CONFIGURED');

  const batchSize = Math.max(1, Math.min(100, options.batchSize ?? 40));
  const concurrency = Math.max(1, Math.min(12, options.concurrency ?? 10));
  const pendingRows = await db.prepare(
    `SELECT phone FROM sms_broadcast_recipients
     WHERE campaign_id = ? AND status = 'pending'
     ORDER BY phone ASC LIMIT ?`,
  ).all(campaignId, batchSize);

  const stamp = options.now.toISOString();
  if (pendingRows.length === 0) {
    await db.prepare(`UPDATE sms_broadcasts SET status='completed', updated_at=?, completed_at=COALESCE(completed_at, ?) WHERE id=?`)
      .run(stamp, stamp, campaignId);
    return { campaign: (await readSmsCampaign(db, campaignId))!, processedInBatch: 0, sentInBatch: 0, failedInBatch: 0, stoppedReason: 'completed' };
  }

  if (current.status !== 'sending') {
    await db.prepare(`UPDATE sms_broadcasts SET status='sending', updated_at=? WHERE id=?`).run(stamp, campaignId);
  }

  const phones = pendingRows.map(row => String(row.phone));
  let hitLowBalance = false;
  const outcomes = await runPool(phones, concurrency, async phone => {
    if (hitLowBalance) return { phone, skipped: true as const };
    const result = await deliverSms(apiKey, { phone, content: current.content, smsno: current.smsno });
    if (!result.ok && result.insufficientBalance) hitLowBalance = true;
    return { phone, skipped: false as const, result };
  });

  let sentInBatch = 0;
  let failedInBatch = 0;
  let unitsInBatch = 0;
  const finishStamp = new Date(Math.max(options.now.getTime(), Date.now())).toISOString();

  await db.transaction(async () => {
    for (const entry of outcomes) {
      if (entry.skipped) continue;
      if (entry.result.ok) {
        sentInBatch++;
        unitsInBatch += entry.result.qnt;
        await db.prepare(
          `UPDATE sms_broadcast_recipients SET status='sent', message_id=?, qnt=?, error=NULL, sent_at=?
           WHERE campaign_id=? AND phone=? AND status='pending'`,
        ).run(entry.result.messageId, entry.result.qnt, finishStamp, campaignId, entry.phone);
      } else if (!entry.result.insufficientBalance) {
        failedInBatch++;
        await db.prepare(
          `UPDATE sms_broadcast_recipients SET status='failed', error=?, sent_at=?
           WHERE campaign_id=? AND phone=? AND status='pending'`,
        ).run(entry.result.error, finishStamp, campaignId, entry.phone);
      }
      // Leave insufficient_balance recipients as 'pending' so topping up resumes cleanly.
    }

    const remainingRow = await db.prepare(
      `SELECT COUNT(*) AS n FROM sms_broadcast_recipients WHERE campaign_id=? AND status='pending'`,
    ).get(campaignId);
    const remaining = Number(remainingRow?.n ?? 0);
    const nextStatus: SmsCampaignStatus = hitLowBalance ? 'paused' : remaining === 0 ? 'completed' : 'sending';
    await db.prepare(
      `UPDATE sms_broadcasts
       SET sent_count = sent_count + ?, failed_count = failed_count + ?, sms_units = sms_units + ?,
           status = ?, updated_at = ?, completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END
       WHERE id = ?`,
    ).run(sentInBatch, failedInBatch, unitsInBatch, nextStatus, finishStamp, nextStatus, finishStamp, campaignId);
  });

  const updated = (await readSmsCampaign(db, campaignId))!;
  return {
    campaign: updated,
    processedInBatch: sentInBatch + failedInBatch,
    sentInBatch,
    failedInBatch,
    stoppedReason: hitLowBalance ? 'insufficient_balance' : updated.status === 'completed' ? 'completed' : null,
  };
}

export async function pauseSmsCampaign(db: Database, campaignId: number, now: Date): Promise<SmsBroadcastRecord> {
  const current = await readSmsCampaign(db, campaignId);
  if (!current) throw new Error('NOT_FOUND');
  if (current.status === 'completed') return current;
  await db.prepare(`UPDATE sms_broadcasts SET status='paused', updated_at=? WHERE id=?`).run(now.toISOString(), campaignId);
  return (await readSmsCampaign(db, campaignId))!;
}
