import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDatabase } from '../server/database.js';
import { createApp } from '../server/index.js';
import type { SmsDeliver } from '../server/sms-broadcast.js';

const DAY = '2030-01-02';
const key = () => ({ 'Idempotency-Key': randomUUID() });

test('admin SMS broadcast filters test/foreign numbers, masks API key, and sends deduplicated resumable batches', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'greentaxi-sms-broadcast-'));
  const db = await createDatabase({ dbPath: join(directory, 'test.sqlite'), production: false });
  const clock = new Date('2030-01-02T06:00:00Z');

  const delivered: Array<{ phone: string; content: string; smsno: 1 | 2 }> = [];
  let failBalanceAfter: number | null = null;
  const deliverSms: SmsDeliver = async (_apiKey, input) => {
    if (failBalanceAfter !== null && delivered.length >= failBalanceAfter) {
      return { ok: false, error: 'Insufficient balance', insufficientBalance: true };
    }
    delivered.push(input);
    return { ok: true, messageId: `msg-${delivered.length}`, qnt: 2 };
  };

  const service = await createApp({
    database: db,
    production: false,
    now: () => clock,
    deferPhoneMigration: false,
    deliverSms,
    fetchSmsBalance: async () => ({ balance: 189.48, overdraft: 0, overdue: 0 }),
  });
  const server = await new Promise<Server>(resolve => {
    const listener = service.app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;
  let cookie = '';

  async function req(path: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: response.status, data: await response.json() as any, headers: response.headers };
  }

  try {
    const setup = await req('/auth/setup', 'POST', { login: 'admin', name: 'Admin', password: 'admin-password-123' });
    assert.equal(setup.status, 201);
    cookie = setup.headers.get('set-cookie')!.split(';')[0];

    await req('/admin/schedule/date', 'PUT', { direction: 'gori-tbilisi', date: DAY, times: ['14:00'] });

    // Seed real Georgian passengers + test/fake numbers
    const phones = [
      { phone: '577111222', name: 'გიორგი', goriAddress: 'სტალინის 1' },
      { phone: '+995 577 11 12 22', name: 'გიორგი', goriAddress: 'სტალინის 1' }, // duplicate
      { phone: '599333444', name: 'ნინო', goriAddress: 'ჭავჭავაძის 5' },
      { phone: '595666777', name: 'ლუკა', goriAddress: 'დადიანის 9' },
      { phone: '555555555', name: '', goriAddress: 'test' }, // fake
      { phone: '599000111', name: 'ტესტი', goriAddress: 'ტესტ მისამართი' }, // test
    ];
    for (const p of phones) {
      const created = await req('/admin/bookings', 'POST', {
        ...p,
        seats: 1,
        direction: 'gori-tbilisi',
        requestedDate: DAY,
        requestedTime: '14:00',
      }, key());
      assert.equal(created.status, 201);
    }

    // 1. Summary before API key is configured
    const summaryBefore = await req('/admin/sms/summary');
    assert.equal(summaryBefore.status, 200);
    assert.equal(summaryBefore.data.configured, false);
    assert.equal(summaryBefore.data.counts.all, 3);
    assert.equal(summaryBefore.data.counts.excluded.testOrFake, 2);

    // 2. Test send fails cleanly before key is saved
    const testFail = await req('/admin/sms/test', 'POST', { phone: '579535320', content: 'გამარჯობა', smsno: 2 });
    assert.equal(testFail.status, 400);

    // 3. Save API key — response masks key and exposes balance
    const configured = await req('/admin/sms/config', 'PUT', { apiKey: 'testapikey1234567890abcdef0810' });
    assert.equal(configured.status, 200);
    assert.equal(configured.data.configured, true);
    assert.equal(configured.data.maskedKey, '••••••••0810');
    assert.equal(configured.data.balance.balance, 189.48);
    assert.ok(!JSON.stringify(configured.data).includes('testapikey1234567890abcdef0810'));

    // 4. Single test SMS works
    const testOk = await req('/admin/sms/test', 'POST', { phone: '579 53 53 20', content: 'სატესტო ტექსტი', smsno: 2 });
    assert.equal(testOk.status, 200);
    assert.equal(testOk.data.phone, '579535320');
    assert.equal(testOk.data.qnt, 2);
    assert.equal(delivered.length, 1);

    // 5. Create campaign (does not send until /step is called)
    delivered.length = 0;
    const campaignRes = await req('/admin/sms/campaigns', 'POST', {
      content: 'გორი-თბილისის ონლაინ ჯავშანი უკვე მწვანე ტაქსის აპლიკაციაშია! გადმოწერეთ აქ: https://green-taxi.ge',
      smsno: 2,
      audience: 'all',
    });
    assert.equal(campaignRes.status, 201);
    const campaignId = campaignRes.data.campaign.id;
    assert.equal(campaignRes.data.campaign.totalRecipients, 3);
    assert.equal(campaignRes.data.campaign.status, 'pending');
    assert.equal(delivered.length, 0);

    // 6. Step 1: hits low balance after 2 deliveries -> auto-pauses cleanly with 1 pending
    failBalanceAfter = 2;
    const step1 = await req(`/admin/sms/campaigns/${campaignId}/step`, 'POST', { batchSize: 10 });
    assert.equal(step1.status, 200);
    assert.equal(step1.data.stoppedReason, 'insufficient_balance');
    assert.equal(step1.data.campaign.status, 'paused');
    assert.equal(step1.data.campaign.sentCount, 2);
    assert.equal(step1.data.campaign.pendingCount, 1);

    // 7. Step 2 after top-up: resumes and sends ONLY the remaining 1 recipient (zero duplicates!)
    failBalanceAfter = null;
    const step2 = await req(`/admin/sms/campaigns/${campaignId}/step`, 'POST', { batchSize: 10 });
    assert.equal(step2.status, 200);
    assert.equal(step2.data.stoppedReason, 'completed');
    assert.equal(step2.data.campaign.status, 'completed');
    assert.equal(step2.data.campaign.sentCount, 3);
    assert.equal(step2.data.campaign.pendingCount, 0);
    assert.equal(step2.data.campaign.smsUnits, 6);
    assert.deepEqual(delivered.map(d => d.phone).sort(), ['577111222', '595666777', '599333444']);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
